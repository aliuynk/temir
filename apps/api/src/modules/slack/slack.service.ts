import { createHmac, randomBytes as cryptoRandomBytes, timingSafeEqual } from 'crypto';

import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { HelperManifest } from '@temir/schemas';

import { SlackEventsRepository } from './repositories/slack-events.repository';
import { SlackHelperInstallsRepository } from './repositories/slack-helper-installs.repository';
import { SlackInstallationsRepository } from './repositories/slack-installations.repository';
import {
  renderSlackBlocksForManifestInputs,
  validateAndSerializeSlackViewInputs,
} from './slack-manifest-form';
import type {
  SlackInstallation,
  SlackHelperInstall,
  SlackOAuthResponse,
  SlackOAuthState,
  SlackSlashCommand,
  SlackInteractionPayload,
  SlackRunContext,
  SlackBlock,
  SlackBlockElement,
  SlackInteractionResponse,
  SlackResponsePayload,
  SlackPostMessageResponse,
  SlackSelectOption,
  SlackViewDefinition,
} from './slack.types';
import { RunSource, RunSurface } from '../runs/dto/create-run.dto';
import { TerminalRunStatuses, RunStatus } from '../runs/domain/run-status';
import type { RunStatusEvent } from '../runs/run-events.emitter';
import { RunEventsEmitter } from '../runs/run-events.emitter';
import { HelpersRepository } from '../runs/repositories/helpers.repository';
import { InstallsRepository } from '../runs/repositories/installs.repository';
import { RunsService } from '../runs/runs.service';

const SLACK_API_BASE = 'https://slack.com/api';
const SLACK_OAUTH_AUTHORIZE = 'https://slack.com/oauth/v2/authorize';
const STATE_EXPIRY_MS = 10 * 60 * 1000; // 10 minutes

const TEMIR_SLASH_COMMAND = 'temir';
const TEMIR_SLACK_WIZARD_CALLBACK_ID = 'temir.slack.temir.v1';
const TEMIR_SLACK_WIZARD_METADATA_SCHEMA = 'temir.slack_wizard.v1';
const TEMIR_HELPER_PICKER_BLOCK_ID = 'temir_helper_install';
const TEMIR_HELPER_PICKER_ACTION_ID = 'helper_install_id';

type TemirSlackWizardMetadataV1 = {
  schema: typeof TEMIR_SLACK_WIZARD_METADATA_SCHEMA;
  step: 'select_helper' | 'run_helper';
  slackInstallationId: string;
  teamId: string;
  channelId: string;
  userId: string;
  responseUrl: string;
  helperSlackInstallId?: string;
};

@Injectable()
export class SlackService {
  private readonly logger = new Logger(SlackService.name);

  private readonly clientId: string;
  private readonly clientSecret: string;
  private readonly signingSecret: string;
  private readonly redirectUri: string;
  private readonly stateSecret: string;
  private readonly enabled: boolean;
  private readonly consoleUrl: string;

	  constructor(
	    private readonly config: ConfigService,
	    private readonly installations: SlackInstallationsRepository,
	    private readonly helperInstalls: SlackHelperInstallsRepository,
	    private readonly events: SlackEventsRepository,
	    private readonly runsService: RunsService,
	    private readonly runEvents: RunEventsEmitter,
	    private readonly installsRepository: InstallsRepository,
	    private readonly helpersRepository: HelpersRepository,
	  ) {
    this.consoleUrl = this.config.get('CONSOLE_URL') || 'http://localhost:5173';
    const envEnabled = (this.config.get<string>('SLACK_ENABLED') ?? 'true') !== 'false';
    const clientId = this.config.get<string>('SLACK_CLIENT_ID');
    const clientSecret = this.config.get<string>('SLACK_CLIENT_SECRET');
    const signingSecret = this.config.get<string>('SLACK_SIGNING_SECRET');
    const redirectUri = this.config.get<string>('SLACK_REDIRECT_URI');

    // Auto-disable if flagged off or required config is missing.
    if (!envEnabled || !clientId || !clientSecret || !signingSecret || !redirectUri) {
      this.enabled = false;
      this.clientId = '';
      this.clientSecret = '';
      this.signingSecret = '';
      this.redirectUri = '';
      this.stateSecret = '';
      const missing = [];
      if (!clientId) missing.push('SLACK_CLIENT_ID');
      if (!clientSecret) missing.push('SLACK_CLIENT_SECRET');
      if (!signingSecret) missing.push('SLACK_SIGNING_SECRET');
      if (!redirectUri) missing.push('SLACK_REDIRECT_URI');
      this.logger.warn(
        `Slack integration disabled (${envEnabled ? 'missing config' : 'SLACK_ENABLED=false'}).` +
          (missing.length ? ` Missing: ${missing.join(', ')}` : ''),
      );
      return;
    }

    this.enabled = true;
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.signingSecret = signingSecret;
    this.redirectUri = redirectUri;
    this.stateSecret =
      this.config.get('SLACK_STATE_SECRET') || cryptoRandomBytes(32).toString('hex');
  }

  // ==========================================================================
  // OAuth Flow
  // ==========================================================================

  /**
   * Generate OAuth authorization URL for Slack app installation.
   */
  generateAuthUrl(tenantId: string, userId: string): string {
    this.assertEnabled();
    const state = this.encodeState({
      tenantId,
      userId,
      nonce: cryptoRandomBytes(16).toString('hex'),
      expiresAt: Date.now() + STATE_EXPIRY_MS,
    });

    const scopes = [
      'commands',
      'chat:write',
      'chat:write.public',
      'app_mentions:read',
      'im:history',
      'im:read',
      'im:write',
      'users:read',
      'files:read',
    ].join(',');

    const params = new URLSearchParams({
      client_id: this.clientId,
      scope: scopes,
      redirect_uri: this.redirectUri,
      state,
    });

    return `${SLACK_OAUTH_AUTHORIZE}?${params.toString()}`;
  }

  /**
   * Handle OAuth callback and complete installation.
   */
  async handleOAuthCallback(code: string, state: string): Promise<SlackInstallation> {
    this.assertEnabled();
    // Verify state
    const stateData = this.decodeState(state);
    if (!stateData || stateData.expiresAt < Date.now()) {
      throw new UnauthorizedException('Invalid or expired OAuth state');
    }

    // Exchange code for tokens
    const response = await this.exchangeCode(code);

    if (!response.ok) {
      this.logger.error(`Slack OAuth failed: ${response.error}`);
      throw new BadRequestException(`Slack OAuth failed: ${response.error}`);
    }

    // Store installation
    const installation = await this.installations.upsert({
      team_id: response.team.id,
      team_name: response.team.name,
      bot_user_id: response.bot_user_id,
      bot_access_token: response.access_token,
      installed_by_user_id: response.authed_user.id,
      app_id: response.app_id,
      scopes: response.scope.split(','),
      tenant_id: stateData.tenantId,
    });

    this.logger.log(
      `Slack app installed for team ${response.team.name} (${response.team.id}) -> tenant ${stateData.tenantId}`,
    );

    return this.toInstallationDomain(installation);
  }

  // ==========================================================================
  // Slack Request Verification
  // ==========================================================================

  /**
   * Verify Slack request signature.
   * @see https://api.slack.com/authentication/verifying-requests-from-slack
   */
  verifySignature(signature: string, timestamp: string, body: string): boolean {
    if (!this.enabled) return false;
    const fiveMinutesAgo = Math.floor(Date.now() / 1000) - 60 * 5;

    // Prevent replay attacks
    if (parseInt(timestamp, 10) < fiveMinutesAgo) {
      this.logger.warn('Slack request timestamp too old');
      return false;
    }

    const sigBasestring = `v0:${timestamp}:${body}`;
    const expectedSignature =
      'v0=' + createHmac('sha256', this.signingSecret).update(sigBasestring, 'utf8').digest('hex');

    try {
      return timingSafeEqual(
        Buffer.from(signature, 'utf8'),
        Buffer.from(expectedSignature, 'utf8'),
      );
    } catch {
      return false;
    }
  }

  // ==========================================================================
  // Slash Command Handling
  // ==========================================================================

  /**
   * Handle a slash command from Slack.
   */
  async handleSlashCommand(command: SlackSlashCommand): Promise<SlackResponsePayload> {
    this.assertEnabled();
    const installation = await this.installations.findByTeamId(command.team_id);

    if (!installation) {
      return {
        response_type: 'ephemeral',
        text: '⚠️ This workspace is not connected to Temir. Please ask an admin to reinstall the app.',
      };
    }

    // Log the event
    const event = await this.events.create({
      team_id: command.team_id,
      event_type: 'slash_command',
      event_ts: command.trigger_id,
      payload: this.sanitizePayload(command),
      error_message: null,
      run_id: null,
	    });

	    try {
	      const normalizedCommand = command.command.replace(/^\//, '');

	      // Phase 1 contract: one primary entrypoint that opens a modal wizard.
	      if (normalizedCommand === TEMIR_SLASH_COMMAND) {
	        await this.openTemirWizardModal(installation, command);
	        await this.events.updateStatus(String(event.event_id), 'completed');
	        return {
	          response_type: 'ephemeral',
	          text: 'Opening Temir…',
	        };
	      }

	      // Legacy: per-helper slash commands (still supported for now).
	      // Find helper for this command
	      let helperInstall = await this.helperInstalls.findByCommand(
	        installation.slack_installation_id,
	        normalizedCommand,
	      );

      // Fall back to default helper if no command match
      if (!helperInstall) {
        helperInstall = await this.helperInstalls.findDefault(installation.slack_installation_id);
      }

      if (!helperInstall) {
        await this.events.updateStatus(String(event.event_id), 'failed', {
          error_message: 'No helper configured for this command',
        });

        return {
          response_type: 'ephemeral',
          text: `⚠️ No helper is configured for \`${command.command}\`. Please configure a helper in the Temir console.`,
        };
      }

	      // Trigger the run
	      const runContext: SlackRunContext = {
	        teamId: command.team_id,
	        channelId: command.channel_id,
	        userId: command.user_id,
	        responseUrl: command.response_url,
	        triggerId: command.trigger_id,
	      };

	      const run = await this.triggerRun(installation, helperInstall, command.text, runContext);

	      await this.events.updateStatus(String(event.event_id), 'processing', {
	        run_id: run.runId,
	      });

	      this.attachSlackRunCompletionNotifications(run.runId, runContext);

	      // Return immediate acknowledgment
	      return {
	        response_type: 'ephemeral',
	        text: `🚀 Running helper... (run ID: \`${run.runId}\`)`,
	        blocks: this.buildRunningBlocks(run.runId),
	      };
    } catch (error) {
      this.logger.error('Slash command handling failed', error);

      await this.events.updateStatus(String(event.event_id), 'failed', {
        error_message: (error as Error).message,
      });

      return {
        response_type: 'ephemeral',
        text: `❌ Failed to start run: ${(error as Error).message}`,
      };
    }
  }

  // ==========================================================================
  // Interactive Payload Handling
  // ==========================================================================

	  /**
	   * Handle interactive payloads (button clicks, modal submissions).
	   */
	  async handleInteraction(payload: SlackInteractionPayload): Promise<SlackInteractionResponse | null> {
	    this.assertEnabled();
	    this.logger.debug(`Handling interaction: ${payload.type}`);

    const installation = await this.installations.findByTeamId(payload.team.id);

    if (!installation) {
      return {
        response_type: 'ephemeral',
        text: '⚠️ Workspace not connected.',
      };
    }

    // Log the event
    await this.events.create({
      team_id: payload.team.id,
      event_type: `interaction_${payload.type}`,
      event_ts: payload.trigger_id,
      payload: this.sanitizePayload(payload),
      error_message: null,
      run_id: null,
	    });

	    switch (payload.type) {
	      case 'block_actions':
	        return this.handleBlockActions(payload, installation);
	      case 'view_submission':
	        return this.handleViewSubmission(payload, installation);
	      case 'block_suggestion':
	        return this.handleBlockSuggestion(payload, installation);
	      default:
	        this.logger.warn(`Unhandled interaction type: ${payload.type}`);
	        return null;
	    }
	  }

	  private async openTemirWizardModal(
	    installation: NonNullable<Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>>,
	    command: SlackSlashCommand,
	  ): Promise<void> {
	    this.assertEnabled();

	    const helperInstalls = await this.helperInstalls.findByInstallation(
	      installation.slack_installation_id,
	    );

	    const metadata: TemirSlackWizardMetadataV1 = {
	      schema: TEMIR_SLACK_WIZARD_METADATA_SCHEMA,
	      step: 'select_helper',
	      slackInstallationId: installation.slack_installation_id,
	      teamId: command.team_id,
	      channelId: command.channel_id,
	      userId: command.user_id,
	      responseUrl: command.response_url,
	    };

	    const view = this.buildTemirHelperPickerView({ helperInstalls, metadata });

	    await this.slackApiCall('views.open', installation.bot_access_token, {
	      trigger_id: command.trigger_id,
	      view,
	    });
	  }

	  private buildTemirHelperPickerView(args: {
	    helperInstalls: Awaited<ReturnType<SlackHelperInstallsRepository['findByInstallation']>>;
	    metadata: TemirSlackWizardMetadataV1;
	  }): SlackViewDefinition {
	    const helpers = args.helperInstalls;
	    const privateMetadata = this.encodeTemirPrivateMetadata(args.metadata);

	    if (helpers.length === 0) {
	      return {
	        type: 'modal',
	        callback_id: TEMIR_SLACK_WIZARD_CALLBACK_ID,
	        private_metadata: privateMetadata,
	        title: { type: 'plain_text', text: 'Temir' },
	        close: { type: 'plain_text', text: 'Close' },
	        blocks: [
	          {
	            type: 'section',
	            text: {
	              type: 'mrkdwn',
	              text: 'No helpers are configured for this workspace yet.\n\nAsk an admin to configure helpers in the Temir console.',
	            },
	          },
	          {
	            type: 'actions',
	            elements: [
	              {
	                type: 'button',
	                text: { type: 'plain_text', text: 'Open Console' },
	                url: `${this.consoleUrl}/settings/integrations`,
	                action_id: 'open_console',
	              },
	            ],
	          },
	        ],
	      };
	    }

	    const options: SlackSelectOption[] = helpers.slice(0, 100).map((h) => ({
	      text: { type: 'plain_text', text: h.helper_id.slice(0, 75) },
	      value: h.slack_helper_install_id,
	    }));

	    const defaultInstall = helpers.find((h) => h.is_default);
	    const initialOption = defaultInstall
	      ? options.find((opt) => opt.value === defaultInstall.slack_helper_install_id)
	      : undefined;

	    return {
	      type: 'modal',
	      callback_id: TEMIR_SLACK_WIZARD_CALLBACK_ID,
	      private_metadata: privateMetadata,
	      title: { type: 'plain_text', text: 'Temir' },
	      submit: { type: 'plain_text', text: 'Next' },
	      close: { type: 'plain_text', text: 'Cancel' },
	      blocks: [
	        {
	          type: 'section',
	          text: {
	            type: 'mrkdwn',
	            text: '*Choose a helper*',
	          },
	        },
	        {
	          type: 'input',
	          block_id: TEMIR_HELPER_PICKER_BLOCK_ID,
	          label: { type: 'plain_text', text: 'Helper' },
	          element: {
	            type: 'static_select',
	            action_id: TEMIR_HELPER_PICKER_ACTION_ID,
	            placeholder: { type: 'plain_text', text: 'Select a helper…' },
	            options,
	            initial_option: initialOption,
	          },
	        },
	        {
	          type: 'context',
	          elements: [
	            {
	              type: 'mrkdwn',
	              text: 'Slack is Phase 1 trigger surface. Complex helpers continue in browser.',
	            },
	          ],
	        },
	      ],
	    };
	  }

	  private encodeTemirPrivateMetadata(metadata: TemirSlackWizardMetadataV1): string {
	    const encoded = JSON.stringify(metadata);
	    if (encoded.length > 2500) {
	      // Slack limit is ~3000; keep a safe margin.
	      throw new Error('Slack wizard metadata too large');
	    }
	    return encoded;
	  }

	  private decodeTemirPrivateMetadata(raw: string | undefined): TemirSlackWizardMetadataV1 | null {
	    if (!raw) return null;
	    try {
	      const parsed = JSON.parse(raw) as Partial<TemirSlackWizardMetadataV1>;
	      if (parsed.schema !== TEMIR_SLACK_WIZARD_METADATA_SCHEMA) return null;
	      if (parsed.step !== 'select_helper' && parsed.step !== 'run_helper') return null;
	      if (typeof parsed.slackInstallationId !== 'string') return null;
	      if (typeof parsed.teamId !== 'string') return null;
	      if (typeof parsed.channelId !== 'string') return null;
	      if (typeof parsed.userId !== 'string') return null;
	      if (typeof parsed.responseUrl !== 'string') return null;
	      if (
	        parsed.helperSlackInstallId !== undefined &&
	        typeof parsed.helperSlackInstallId !== 'string'
	      ) {
	        return null;
	      }
	      return parsed as TemirSlackWizardMetadataV1;
	    } catch {
	      return null;
	    }
	  }

	  private checkSlackRunnableManifest(manifest: HelperManifest): { runnable: boolean; reasons: string[] } {
	    const reasons: string[] = [];

	    if (!manifest.surfaces.includes('slack')) {
	      reasons.push('This helper is not marked as Slack-supported.');
	    }

	    if (manifest.inputs.some((input) => input.type === 'file')) {
	      reasons.push('This helper requires file upload (not supported in Slack modals).');
	    }

	    return { runnable: reasons.length === 0, reasons };
	  }

	  private buildTemirRunHelperView(args: {
	    metadata: TemirSlackWizardMetadataV1;
	    helperId: string;
	    manifest: HelperManifest;
	    inputBlocks: SlackBlock[];
	  }): SlackViewDefinition {
	    const privateMetadata = this.encodeTemirPrivateMetadata(args.metadata);
	    const titleText = (args.manifest.name || args.helperId).slice(0, 24);
	    const helperUrl = this.helperConsoleUrl(args.helperId);
	    const description = args.manifest.description?.slice(0, 2000) ?? '';

	    const blocks: SlackBlock[] = [
	      {
	        type: 'section',
	        text: {
	          type: 'mrkdwn',
	          text: `*${args.manifest.name}*\n${description}`,
	        },
	      },
	    ];

	    if (args.inputBlocks.length === 0) {
	      blocks.push({
	        type: 'context',
	        elements: [
	          {
	            type: 'mrkdwn',
	            text: 'This helper has no inputs.',
	          },
	        ],
	      });
	    } else {
	      blocks.push(...args.inputBlocks);
	    }

	    blocks.push({
	      type: 'context',
	      elements: [
	        {
	          type: 'mrkdwn',
	          text: `Need advanced input flows? <${helperUrl}|Continue in browser>.`,
	        },
	      ],
	    });

	    return {
	      type: 'modal',
	      callback_id: TEMIR_SLACK_WIZARD_CALLBACK_ID,
	      private_metadata: privateMetadata,
	      title: { type: 'plain_text', text: titleText },
	      submit: { type: 'plain_text', text: 'Run' },
	      close: { type: 'plain_text', text: 'Cancel' },
	      blocks,
	    };
	  }

		  private buildTemirUnsupportedHelperView(args: {
		    helperId: string;
		    helperName: string;
		    reasons: string[];
		  }): SlackViewDefinition {
	    const helperUrl = this.helperConsoleUrl(args.helperId);
	    const reasonsText = args.reasons.map((r) => `• ${r}`).join('\n');

	    return {
	      type: 'modal',
	      title: { type: 'plain_text', text: 'Temir' },
	      close: { type: 'plain_text', text: 'Close' },
	      blocks: [
	        {
	          type: 'section',
	          text: {
	            type: 'mrkdwn',
	            text: `*${args.helperName}* can’t be run from Slack right now.\n\n${reasonsText}`,
	          },
	        },
	        {
	          type: 'actions',
	          elements: [
	            {
	              type: 'button',
	              text: { type: 'plain_text', text: 'Continue in Browser' },
	              url: helperUrl,
	              action_id: 'continue_in_browser',
	            },
	          ],
	        },
	      ],
		    };
		  }

		  private buildTemirInfoView(message: string): SlackViewDefinition {
		    return {
		      type: 'modal',
		      title: { type: 'plain_text', text: 'Temir' },
		      close: { type: 'plain_text', text: 'Close' },
		      blocks: [
		        {
		          type: 'section',
		          text: {
		            type: 'mrkdwn',
		            text: message,
		          },
		        },
		      ],
		    };
		  }

		  // ==========================================================================
		  // Run Triggering
		  // ==========================================================================

  /**
   * Trigger a helper run from Slack.
   */
	  private async triggerRun(
	    installation: Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>,
	    helperInstall: Awaited<ReturnType<SlackHelperInstallsRepository['findByCommand']>>,
	    inputText: string,
	    context: SlackRunContext,
	  ) {
    this.assertEnabled();
    if (!installation || !helperInstall) {
      throw new NotFoundException('Installation or helper not found');
    }

    // Get the base install record
    const install = await this.installsRepository.findById(helperInstall.install_id);

	    // Get latest helper version
	    const helperVersion = await this.helpersRepository.findLatest(helperInstall.helper_id);

	    // Build inputs from the command text
	    const inputs = this.parseInputsFromText(inputText, helperVersion.manifest);

	    // Create the run
	    const run = await this.runsService.createRun({
	      tenantId: installation.tenant_id,
	      installId: install.install_id,
	      helperId: helperInstall.helper_id,
	      helperVersion: helperVersion.version,
	      source: RunSource.ExternalHttp, // Slack commands are similar to external HTTP
	      surface: RunSurface.Slack,
	      priceMinor: 0, // TODO: Determine pricing from manifest/install config
	      inputs,
	      metadata: {
	        slack: context,
	        user: {
	          id: this.slackActorId(context.teamId, context.userId),
	        },
	      },
	    });

	    return run;
	  }

	  private async triggerRunWithInputs(
	    installation: Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>,
	    helperInstall: Awaited<ReturnType<SlackHelperInstallsRepository['findById']>>,
	    helperVersion: string,
	    inputs: Record<string, unknown>,
	    context: SlackRunContext,
	  ) {
	    this.assertEnabled();
	    if (!installation || !helperInstall) {
	      throw new NotFoundException('Installation or helper not found');
	    }

	    // Get the base install record
	    const install = await this.installsRepository.findById(helperInstall.install_id);

	    return this.runsService.createRun({
	      tenantId: installation.tenant_id,
	      installId: install.install_id,
	      helperId: helperInstall.helper_id,
	      helperVersion,
	      source: RunSource.ExternalHttp,
	      surface: RunSurface.Slack,
	      priceMinor: 0,
	      inputs,
	      metadata: {
	        slack: context,
	        user: {
	          id: this.slackActorId(context.teamId, context.userId),
	        },
	      },
	    });
	  }

  // ==========================================================================
  // Slack API Calls
  // ==========================================================================

  /**
   * Post a message to Slack.
   */
  async postMessage(
    botToken: string,
    channel: string,
    text: string,
    options?: {
      blocks?: SlackBlock[];
      threadTs?: string;
      unfurlLinks?: boolean;
    },
  ): Promise<SlackPostMessageResponse> {
    this.assertEnabled();
    const body: Record<string, unknown> = {
      channel,
      text,
      unfurl_links: options?.unfurlLinks ?? false,
    };

    if (options?.blocks) {
      body.blocks = options.blocks;
    }

    if (options?.threadTs) {
      body.thread_ts = options.threadTs;
    }

    return this.slackApiCall<SlackPostMessageResponse>('chat.postMessage', botToken, body);
  }

  /**
   * Post to a response URL (for slash commands and interactions).
   */
  async postToResponseUrl(responseUrl: string, payload: SlackResponsePayload): Promise<void> {
    this.assertEnabled();
    const response = await fetch(responseUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      const text = await response.text();
      this.logger.error(`Failed to post to response URL: ${text}`);
      throw new Error(`Failed to post to response URL: ${response.status}`);
    }
  }

  /**
   * Post run result back to Slack.
   */
	  async postRunResult(
	    runId: string,
	    result: {
	      success: boolean;
	      outputs?: Record<string, unknown>;
	      error?: string;
	      receiptUrl?: string;
	    },
	    context: SlackRunContext,
	  ): Promise<void> {
    const installation = await this.installations.findByTeamId(context.teamId);

    if (!installation) {
      this.logger.error(`No installation found for team ${context.teamId}`);
      return;
    }

    const blocks = this.buildResultBlocks(runId, result);

    // Post to response URL if available (preferred for slash commands)
    if (context.responseUrl) {
      await this.postToResponseUrl(context.responseUrl, {
        response_type: 'in_channel',
        replace_original: false,
        blocks,
        text: result.success
          ? `✅ Run completed: ${runId}`
          : `❌ Run failed: ${result.error ?? 'Unknown error'}`,
      });
    } else {
      // Fall back to direct message
      await this.postMessage(
        installation.bot_access_token,
        context.channelId,
        result.success ? '✅ Run completed' : '❌ Run failed',
        {
          blocks,
          threadTs: context.threadTs,
        },
      );
    }

    // Update event status
    const recentEvents = await this.events.findRecentByTeam(context.teamId, 10);
    const matchingEvent = recentEvents.find((e) => e.run_id === runId);
    if (matchingEvent) {
      await this.events.updateStatus(
        String(matchingEvent.event_id),
        result.success ? 'completed' : 'failed',
        result.error ? { error_message: result.error } : undefined,
      );
	    }
	  }

	  private attachSlackRunCompletionNotifications(runId: string, context: SlackRunContext): void {
	    this.assertEnabled();
	    const timeoutMs = 30 * 60 * 1000;
	    const startedAt = Date.now();

	    let unsubscribe: (() => void) | undefined;
	    const timeout = setTimeout(() => {
	      if (unsubscribe) {
	        unsubscribe();
	      }
	      this.logger.warn(
	        { runId, elapsedMs: Date.now() - startedAt },
	        'Slack run notifier timed out before terminal status',
	      );
	    }, timeoutMs);

	    unsubscribe = this.runEvents.subscribe(runId, (event: RunStatusEvent) => {
	      if (!TerminalRunStatuses.has(event.status)) {
	        return;
	      }
	      if (unsubscribe) {
	        unsubscribe();
	        unsubscribe = undefined;
	      }
	      clearTimeout(timeout);
	      void this.postTerminalRunResultToSlack(event, context);
	    });
	  }

	  private async postTerminalRunResultToSlack(event: RunStatusEvent, context: SlackRunContext) {
	    const runId = event.runId;

	    if (event.status === RunStatus.Succeeded) {
	      await this.postRunResult(
	        runId,
	        {
	          success: true,
	          outputs: event.outputs ?? {},
	          receiptUrl: event.receiptId ? this.receiptConsoleUrl(event.receiptId) : undefined,
	        },
	        context,
	      );
	      return;
	    }

	    if (event.status === RunStatus.Cancelled) {
	      await this.postRunResult(
	        runId,
	        {
	          success: false,
	          error: 'Run cancelled',
	        },
	        context,
	      );
	      return;
	    }

	    if (event.status === RunStatus.Refunded) {
	      await this.postRunResult(
	        runId,
	        {
	          success: false,
	          error: 'Run refunded',
	        },
	        context,
	      );
	      return;
	    }

	    if (event.status === RunStatus.Failed) {
	      await this.postRunResult(
	        runId,
	        {
	          success: false,
	          error: this.formatRunError(event.error),
	        },
	        context,
	      );
	      return;
	    }
	  }

	  private receiptConsoleUrl(receiptId: string): string {
	    return `${this.consoleUrl}/console/receipts/${encodeURIComponent(receiptId)}`;
	  }

	  private formatRunError(error: Record<string, unknown> | null | undefined): string {
	    if (!error) return 'Unknown error';
	    if (typeof error.message === 'string') return error.message;
	    try {
	      return JSON.stringify(error);
	    } catch {
	      return 'Unknown error';
	    }
	  }

	  // ==========================================================================
	  // Helper Install Management
	  // ==========================================================================

  /**
   * Configure a helper for a Slack installation.
   */
  async configureHelper(
    slackInstallationId: string,
    helperId: string,
    config: {
      slashCommand?: string;
      defaultChannelId?: string;
      isDefault?: boolean;
    },
  ): Promise<SlackHelperInstall> {
    const installation = await this.installations.findById(slackInstallationId);
    if (!installation) {
      throw new NotFoundException(`Slack installation ${slackInstallationId} not found`);
    }

    // Verify helper exists
    await this.helpersRepository.findLatest(helperId);

    // Check if already installed
    const existing = await this.helperInstalls.findByInstallationAndHelper(
      slackInstallationId,
      helperId,
    );

    if (existing) {
      // Update existing
      const updated = await this.helperInstalls.update(existing.slack_helper_install_id, {
        slash_command: config.slashCommand ?? existing.slash_command,
        default_channel_id: config.defaultChannelId ?? existing.default_channel_id,
        is_default: config.isDefault ?? existing.is_default,
      });
      return this.toHelperInstallDomain(updated!);
    }

    // Create base install record
    const baseInstall = await this.installsRepository.create({
      installId: `inst_slack_${cryptoRandomBytes(8).toString('hex')}`,
      tenantId: installation.tenant_id,
      helperId,
      surface: RunSurface.Slack,
    });

    // Create Slack helper install
    const helperInstall = await this.helperInstalls.create({
      slack_installation_id: slackInstallationId,
      install_id: baseInstall.install_id,
      helper_id: helperId,
      slash_command: config.slashCommand ?? null,
      default_channel_id: config.defaultChannelId ?? null,
      is_default: config.isDefault ?? false,
    });

    return this.toHelperInstallDomain(helperInstall);
  }

  /**
   * List helpers configured for a Slack installation.
   */
  async listHelpers(slackInstallationId: string): Promise<SlackHelperInstall[]> {
    const installs = await this.helperInstalls.findByInstallation(slackInstallationId);
    return installs.map(this.toHelperInstallDomain);
  }

  /**
   * Get installation for a tenant.
   */
  async getInstallationForTenant(tenantId: string): Promise<SlackInstallation | null> {
    const installations = await this.installations.findByTenantId(tenantId);
    if (installations.length === 0) return null;
    return this.toInstallationDomain(installations[0]);
  }

  /**
   * List all installations for a tenant.
   */
  async listInstallations(tenantId: string): Promise<SlackInstallation[]> {
    const installations = await this.installations.findByTenantId(tenantId);
    return installations.map(this.toInstallationDomain);
  }

  // ==========================================================================
  // Private Helpers
  // ==========================================================================

  private async exchangeCode(code: string): Promise<SlackOAuthResponse> {
    const params = new URLSearchParams({
      client_id: this.clientId,
      client_secret: this.clientSecret,
      code,
      redirect_uri: this.redirectUri,
    });

    const response = await fetch(`${SLACK_API_BASE}/oauth.v2.access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    return response.json() as Promise<SlackOAuthResponse>;
  }

  private async slackApiCall<T>(
    method: string,
    token: string,
    body: Record<string, unknown>,
  ): Promise<T> {
    const response = await fetch(`${SLACK_API_BASE}/${method}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
    });

    const result = (await response.json()) as T & { ok: boolean; error?: string };

    if (!result.ok) {
      throw new Error(`Slack API error: ${result.error}`);
    }

    return result;
  }

  private encodeState(state: SlackOAuthState): string {
    const json = JSON.stringify(state);
    const hmac = createHmac('sha256', this.stateSecret).update(json).digest('hex');
    const payload = Buffer.from(json).toString('base64url');
    return `${payload}.${hmac}`;
  }

  private decodeState(state: string): SlackOAuthState | null {
    try {
      const parts = state.split('.');
      if (parts.length !== 2) return null;

      const [payload, hmac] = parts;
      if (!payload || !hmac) return null;

      const json = Buffer.from(payload, 'base64url').toString('utf8');
      const expectedHmac = createHmac('sha256', this.stateSecret).update(json).digest('hex');

      if (!timingSafeEqual(Buffer.from(hmac, 'utf8'), Buffer.from(expectedHmac, 'utf8'))) {
        return null;
      }

      return JSON.parse(json) as SlackOAuthState;
    } catch {
      return null;
    }
  }

	  private slackActorId(teamId: string, userId: string): string {
	    return `slack:${teamId}:${userId}`;
	  }

	  private runConsoleUrl(runId: string): string {
	    return `${this.consoleUrl}/console/runs/${encodeURIComponent(runId)}`;
	  }

	  private helperConsoleUrl(helperId: string): string {
	    return `${this.consoleUrl}/console/helpers/${encodeURIComponent(helperId)}`;
	  }

	  private parseInputsFromText(text: string, manifest: HelperManifest): Record<string, unknown> {
	    const inputs = manifest.inputs ?? [];

	    if (inputs.length === 0) {
	      return { text };
	    }

	    const primaryInput = inputs.find((input) =>
	      ['prompt', 'text', 'input', 'query', 'message'].includes(input.name.toLowerCase()),
	    );

	    const key = primaryInput?.name ?? inputs[0]?.name ?? 'text';
	    return { [key]: text };
	  }

  private sanitizePayload(payload: unknown): unknown {
    // Remove sensitive data before storing
    const sanitized = JSON.parse(JSON.stringify(payload));
    delete sanitized.token;
    delete sanitized.response_url;
    return sanitized;
  }

  private assertEnabled() {
    if (!this.enabled) {
      throw new UnauthorizedException('Slack integration is disabled');
    }
  }

	  private buildRunningBlocks(runId: string): SlackBlock[] {
	    return [
	      {
	        type: 'section',
	        text: {
	          type: 'mrkdwn',
	          text: '🚀 *Running helper...*',
	        },
	      },
	      {
	        type: 'actions',
	        elements: [
	          {
	            type: 'button',
	            text: { type: 'plain_text', text: 'View in Console' },
	            url: this.runConsoleUrl(runId),
	            action_id: 'view_run',
	          },
	        ],
	      },
	      {
	        type: 'context',
	        elements: [
	          {
	            type: 'mrkdwn' as const,
	            text: `Run ID: \`${runId}\``,
	          },
	        ],
	      },
	    ];
	  }

  private buildResultBlocks(
    runId: string,
    result: {
      success: boolean;
      outputs?: Record<string, unknown>;
      error?: string;
      receiptUrl?: string;
    },
  ): SlackBlock[] {
    const blocks: SlackBlock[] = [];

    if (result.success) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '✅ *Run completed successfully*',
        },
      });

      // Add outputs
	      if (result.outputs) {
	        const outputText = this.formatOutputs(result.outputs);
	        if (outputText) {
	          blocks.push({
            type: 'section',
            text: {
              type: 'mrkdwn',
              text: outputText,
            },
	          });
	        }
	      }

	      const actionElements: SlackBlockElement[] = [
	        {
	          type: 'button',
	          text: { type: 'plain_text', text: 'View in Console' },
	          url: this.runConsoleUrl(runId),
	          action_id: 'view_run',
	        },
	      ];

	      if (result.receiptUrl) {
	        actionElements.push({
	          type: 'button',
	          text: { type: 'plain_text', text: '📄 View Receipt', emoji: true },
	          url: result.receiptUrl,
	          action_id: 'view_receipt',
	        });
	      }

	      blocks.push({ type: 'actions', elements: actionElements });
	    } else {
	      blocks.push({
	        type: 'section',
	        text: {
	          type: 'mrkdwn',
	          text: `❌ *Run failed*\n${result.error ?? 'Unknown error'}`,
	        },
	      });
	      blocks.push({
	        type: 'actions',
	        elements: [
	          {
	            type: 'button',
	            text: { type: 'plain_text', text: 'View in Console' },
	            url: this.runConsoleUrl(runId),
	            action_id: 'view_run',
	          },
	        ],
	      });
	    }

    blocks.push({
      type: 'context',
      elements: [
        {
          type: 'mrkdwn' as const,
          text: `Run ID: \`${runId}\``,
        },
      ],
    });

    return blocks;
  }

  private formatOutputs(outputs: Record<string, unknown>): string {
    const parts: string[] = [];

    for (const [key, value] of Object.entries(outputs)) {
      if (typeof value === 'string') {
        parts.push(`*${key}:* ${value}`);
      } else if (value !== null && value !== undefined) {
        parts.push(`*${key}:* \`${JSON.stringify(value)}\``);
      }
    }

    return parts.join('\n');
  }

	  private async handleBlockActions(
	    payload: SlackInteractionPayload,
	    _installation: NonNullable<Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>>,
	  ): Promise<SlackInteractionResponse | null> {
    const action = payload.actions?.[0];
    if (!action) return null;

    this.logger.debug(`Block action: ${action.action_id}`);
    return null;
  }

	  private async handleBlockSuggestion(
	    payload: SlackInteractionPayload,
	    installation: NonNullable<Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>>,
	  ): Promise<SlackInteractionResponse | null> {
	    this.logger.debug(
	      `Block suggestion: action_id=${payload.action_id ?? 'unknown'} block_id=${payload.block_id ?? 'unknown'}`,
	    );

	    const view = payload.view;
	    if (!view) return { options: [] };

	    // Only handle our wizard's external_select for now.
	    if (view.callback_id !== TEMIR_SLACK_WIZARD_CALLBACK_ID) {
	      return { options: [] };
	    }

	    const metadata = this.decodeTemirPrivateMetadata(view.private_metadata);
	    if (!metadata || metadata.step !== 'run_helper' || !metadata.helperSlackInstallId) {
	      return { options: [] };
	    }

	    const inputName = payload.action_id;
	    if (!inputName) return { options: [] };

	    const helperInstall = await this.helperInstalls.findById(metadata.helperSlackInstallId);
	    if (
	      !helperInstall ||
	      !helperInstall.is_active ||
	      helperInstall.slack_installation_id !== installation.slack_installation_id
	    ) {
	      return { options: [] };
	    }

	    const helperVersion = await this.helpersRepository.findLatest(helperInstall.helper_id);
	    const manifestInput = helperVersion.manifest.inputs.find((input) => input.name === inputName);

	    if (!manifestInput || manifestInput.type !== 'enum') {
	      return { options: [] };
	    }

	    const query = (payload.value ?? '').trim().toLowerCase();
	    const options = manifestInput.options
	      .filter((opt) => {
	        if (!query) return true;
	        return (
	          opt.value.toLowerCase().includes(query) ||
	          (opt.label ? opt.label.toLowerCase().includes(query) : false)
	        );
	      })
	      .slice(0, 100)
	      .map((opt) => ({
	        text: { type: 'plain_text' as const, text: (opt.label ?? opt.value).slice(0, 75) },
	        value: opt.value,
	      }));

	    return { options };
	  }

	  private async handleViewSubmission(
	    payload: SlackInteractionPayload,
	    installation: NonNullable<Awaited<ReturnType<SlackInstallationsRepository['findByTeamId']>>>,
	  ): Promise<SlackInteractionResponse | null> {
    const view = payload.view;
    if (!view) return null;

    this.logger.debug(`View submission: ${view.callback_id}`);

    if (view.callback_id !== TEMIR_SLACK_WIZARD_CALLBACK_ID) {
      return null;
    }

	    const metadata = this.decodeTemirPrivateMetadata(view.private_metadata);

	    if (!metadata) {
	      return {
	        response_action: 'update',
	        view: this.buildTemirInfoView('This Temir modal has expired. Please rerun `/temir`.'),
	      };
	    }

	    if (metadata.slackInstallationId !== installation.slack_installation_id) {
	      return {
	        response_action: 'update',
	        view: this.buildTemirInfoView('Workspace mismatch. Please rerun `/temir`.'),
	      };
	    }

    if (metadata.step === 'select_helper') {
      const selectedHelperInstallId =
        view.state?.values?.[TEMIR_HELPER_PICKER_BLOCK_ID]?.[TEMIR_HELPER_PICKER_ACTION_ID]
          ?.selected_option?.value;

      if (!selectedHelperInstallId) {
        return {
          response_action: 'errors',
          errors: {
            [TEMIR_HELPER_PICKER_BLOCK_ID]: 'Please select a helper.',
          },
        };
      }

      const helperInstall = await this.helperInstalls.findById(selectedHelperInstallId);

      if (!helperInstall || !helperInstall.is_active) {
        return {
          response_action: 'errors',
          errors: {
            [TEMIR_HELPER_PICKER_BLOCK_ID]: 'That helper is no longer available. Please select another.',
          },
        };
      }

      if (helperInstall.slack_installation_id !== installation.slack_installation_id) {
        return {
          response_action: 'errors',
          errors: {
            [TEMIR_HELPER_PICKER_BLOCK_ID]: 'Invalid helper selection.',
          },
        };
      }

      const helperVersion = await this.helpersRepository.findLatest(helperInstall.helper_id);
      const slackSupport = this.checkSlackRunnableManifest(helperVersion.manifest);

      if (!slackSupport.runnable) {
        return {
          response_action: 'update',
          view: this.buildTemirUnsupportedHelperView({
            helperId: helperInstall.helper_id,
            helperName: helperVersion.manifest.name,
            reasons: slackSupport.reasons,
          }),
        };
      }

      const { blocks, unsupportedInputs } = renderSlackBlocksForManifestInputs(
        helperVersion.manifest.inputs,
      );

      if (unsupportedInputs.length > 0) {
        return {
          response_action: 'update',
          view: this.buildTemirUnsupportedHelperView({
            helperId: helperInstall.helper_id,
            helperName: helperVersion.manifest.name,
            reasons: ['This helper contains unsupported inputs for Slack.'],
          }),
        };
      }

      const nextMetadata: TemirSlackWizardMetadataV1 = {
        ...metadata,
        step: 'run_helper',
        helperSlackInstallId: helperInstall.slack_helper_install_id,
      };

      return {
        response_action: 'update',
        view: this.buildTemirRunHelperView({
          metadata: nextMetadata,
          helperId: helperInstall.helper_id,
          manifest: helperVersion.manifest,
          inputBlocks: blocks,
        }),
      };
    }

	    if (!metadata.helperSlackInstallId) {
	      return {
	        response_action: 'update',
	        view: this.buildTemirInfoView('This Temir modal is missing context. Please rerun `/temir`.'),
	      };
	    }

	    const helperInstall = await this.helperInstalls.findById(metadata.helperSlackInstallId);
	    if (!helperInstall || !helperInstall.is_active) {
	      return {
	        response_action: 'update',
	        view: this.buildTemirInfoView('That helper is no longer available. Please rerun `/temir`.'),
	      };
	    }

	    if (helperInstall.slack_installation_id !== installation.slack_installation_id) {
	      return {
	        response_action: 'update',
	        view: this.buildTemirInfoView('Workspace mismatch. Please rerun `/temir`.'),
	      };
	    }

    const helperVersion = await this.helpersRepository.findLatest(helperInstall.helper_id);
    const slackSupport = this.checkSlackRunnableManifest(helperVersion.manifest);
    if (!slackSupport.runnable) {
      return {
        response_action: 'update',
        view: this.buildTemirUnsupportedHelperView({
          helperId: helperInstall.helper_id,
          helperName: helperVersion.manifest.name,
          reasons: slackSupport.reasons,
        }),
      };
    }

    const stateValues = view.state?.values ?? {};
    const validated = validateAndSerializeSlackViewInputs({
      manifestInputs: helperVersion.manifest.inputs,
      stateValues,
    });

    if (!validated.ok) {
      return {
        response_action: 'errors',
        errors: validated.errorsByBlockId,
      };
    }

    const runContext: SlackRunContext = {
      teamId: metadata.teamId,
      channelId: metadata.channelId,
      userId: metadata.userId,
      responseUrl: metadata.responseUrl,
      triggerId: payload.trigger_id,
    };

    try {
	      const run = await this.triggerRunWithInputs(
	        installation,
	        helperInstall,
	        helperVersion.version,
	        validated.inputs,
	        runContext,
	      );

	      this.attachSlackRunCompletionNotifications(run.runId, runContext);

	      // Fire-and-forget Slack updates; modal response must return quickly.
	      if (runContext.responseUrl) {
	        void this.postToResponseUrl(runContext.responseUrl, {
	          response_type: 'ephemeral',
	          text: `🚀 Running ${helperVersion.manifest.name}…`,
	          blocks: this.buildRunningBlocks(run.runId),
	        });
	      }

      return { response_action: 'clear' };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start run';
      const firstBlockId = helperVersion.manifest.inputs[0]?.name
        ? `input_${helperVersion.manifest.inputs[0].name}`
        : TEMIR_HELPER_PICKER_BLOCK_ID;

      return {
        response_action: 'errors',
        errors: {
          [firstBlockId]: message,
        },
      };
    }
  }

  // ==========================================================================
  // Event Handlers (App Mention, DM, App Home)
  // ==========================================================================

  /**
   * Handle @mention events - triggers the default helper for the workspace.
   */
  async handleAppMention(
    teamId: string,
    channelId: string,
    userId: string,
    text: string,
    threadTs?: string,
  ): Promise<void> {
    this.assertEnabled();
    const installation = await this.installations.findByTeamId(teamId);

    if (!installation) {
      this.logger.warn(`No installation found for team ${teamId} during app mention`);
      return;
    }

    // Log the event
    await this.events.create({
      team_id: teamId,
      event_type: 'app_mention',
      event_ts: `mention_${Date.now()}`,
      payload: { channel: channelId, user: userId, text: text.substring(0, 500) },
      error_message: null,
      run_id: null,
    });

    // Find default helper
    const defaultHelper = await this.helperInstalls.findDefault(installation.slack_installation_id);

    if (!defaultHelper) {
      // No default helper configured, send a helpful message
      await this.postMessage(
        installation.bot_access_token,
        channelId,
        "👋 I'm connected but no default helper is configured. Please set up a helper in the Temir console.",
        { threadTs },
      );
      return;
    }

    // Remove the bot mention from the text
    const cleanedText = text.replace(/<@[A-Z0-9]+>/g, '').trim();

	    // Trigger the run
	    try {
	      const runContext: SlackRunContext = {
	        teamId,
	        channelId,
	        userId,
	        responseUrl: '', // No response URL for events
	        threadTs,
	      };
	      const run = await this.triggerRun(installation, defaultHelper, cleanedText, runContext);
	      this.attachSlackRunCompletionNotifications(run.runId, runContext);

	      // Send acknowledgment
	      await this.postMessage(
	        installation.bot_access_token,
	        channelId,
        `🚀 Processing your request... (run ID: \`${run.runId}\`)`,
        { threadTs },
      );
    } catch (error) {
      this.logger.error('Failed to trigger run from app mention', error);
      await this.postMessage(
        installation.bot_access_token,
        channelId,
        `❌ Sorry, something went wrong. Please try again later.`,
        { threadTs },
      );
    }
  }

  /**
   * Handle direct message events - triggers the default helper.
   */
  async handleDirectMessage(
    teamId: string,
    channelId: string,
    userId: string,
    text: string,
    threadTs?: string,
  ): Promise<void> {
    this.assertEnabled();
    const installation = await this.installations.findByTeamId(teamId);

    if (!installation) {
      this.logger.warn(`No installation found for team ${teamId} during DM`);
      return;
    }

    // Don't respond to bot's own messages
    if (userId === installation.bot_user_id) {
      return;
    }

    // Log the event
    await this.events.create({
      team_id: teamId,
      event_type: 'direct_message',
      event_ts: `dm_${Date.now()}`,
      payload: { channel: channelId, user: userId, text: text.substring(0, 500) },
      error_message: null,
      run_id: null,
    });

    // Find default helper
    const defaultHelper = await this.helperInstalls.findDefault(installation.slack_installation_id);

    if (!defaultHelper) {
      await this.postMessage(
        installation.bot_access_token,
        channelId,
        "👋 Hi! I'm connected but no default helper is configured yet. Please ask your admin to set one up in the Temir console.",
        { threadTs },
      );
      return;
    }

	    // Trigger the run
	    try {
	      const runContext: SlackRunContext = {
	        teamId,
	        channelId,
	        userId,
	        responseUrl: '',
	        threadTs,
	      };
	      const run = await this.triggerRun(installation, defaultHelper, text, runContext);
	      this.attachSlackRunCompletionNotifications(run.runId, runContext);

	      // Send acknowledgment
	      await this.postMessage(
	        installation.bot_access_token,
	        channelId,
        `🚀 Processing... (run ID: \`${run.runId}\`)`,
        { threadTs },
      );
    } catch (error) {
      this.logger.error('Failed to trigger run from DM', error);
      await this.postMessage(
        installation.bot_access_token,
        channelId,
        `❌ Sorry, something went wrong. Please try again later.`,
        { threadTs },
      );
    }
  }

  /**
   * Publish App Home view for a user.
   * Shows configured helpers and quick actions.
   */
  async publishAppHome(teamId: string, userId: string): Promise<void> {
    this.assertEnabled();
    const installation = await this.installations.findByTeamId(teamId);

    if (!installation) {
      this.logger.warn(`No installation found for team ${teamId} during app home open`);
      return;
    }

    // Get configured helpers
    const helpers = await this.helperInstalls.findByInstallation(
      installation.slack_installation_id,
    );

    // Build the home view
    const blocks: SlackBlock[] = [
      {
        type: 'header',
        text: {
          type: 'plain_text',
          text: '🤖 Temir',
          emoji: true,
        },
      },
      {
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: 'Run AI helpers directly from Slack using slash commands or @mentions.',
        },
      },
      { type: 'divider' },
    ];

    if (helpers.length === 0) {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: '*No helpers configured yet*\n\nAsk your admin to configure helpers in the Temir console.',
        },
      });
    } else {
      blocks.push({
        type: 'section',
        text: {
          type: 'mrkdwn',
          text: `*Configured Helpers (${helpers.length})*`,
        },
      });

      for (const helper of helpers) {
        const commandText = helper.slash_command
          ? `Use \`/${helper.slash_command}\` to run`
          : '_No slash command_';
        const defaultBadge = helper.is_default ? ' ⭐ Default' : '';

        blocks.push({
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*${helper.helper_id}*${defaultBadge}\n${commandText}`,
          },
        });
      }
    }

    blocks.push(
      { type: 'divider' },
      {
        type: 'context',
        elements: [
          {
            type: 'mrkdwn' as const,
            text: `Connected to Temir • Workspace: ${installation.team_name}`,
          },
        ],
      },
    );

    // Publish the view
    await this.slackApiCall('views.publish', installation.bot_access_token, {
      user_id: userId,
      view: {
        type: 'home',
        blocks,
      },
    });

    this.logger.debug(`Published app home for user ${userId} in team ${teamId}`);
  }

  private toInstallationDomain(
    row: Awaited<ReturnType<SlackInstallationsRepository['findById']>>,
  ): SlackInstallation {
    if (!row) throw new NotFoundException('Installation not found');

    return {
      slackInstallationId: row.slack_installation_id,
      teamId: row.team_id,
      teamName: row.team_name,
      botUserId: row.bot_user_id,
      botAccessToken: row.bot_access_token,
      installedByUserId: row.installed_by_user_id,
      appId: row.app_id,
      scopes: row.scopes,
      tenantId: row.tenant_id,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }

  private toHelperInstallDomain(
    row: Awaited<ReturnType<SlackHelperInstallsRepository['findById']>>,
  ): SlackHelperInstall {
    if (!row) throw new NotFoundException('Helper install not found');

    return {
      slackHelperInstallId: row.slack_helper_install_id,
      slackInstallationId: row.slack_installation_id,
      installId: row.install_id,
      helperId: row.helper_id,
      slashCommand: row.slash_command,
      defaultChannelId: row.default_channel_id,
      isDefault: row.is_default,
      isActive: row.is_active,
      createdAt: new Date(row.created_at),
      updatedAt: new Date(row.updated_at),
    };
  }
}
