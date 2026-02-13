/**
 * Slack integration types for Temir.
 *
 * These types model:
 * - OAuth flow data
 * - Slack event payloads (commands, interactions)
 * - Internal domain models
 */

/**
 * Slack OAuth response after code exchange.
 */
export interface SlackOAuthResponse {
  ok: boolean;
  access_token: string;
  token_type: string;
  scope: string;
  bot_user_id: string;
  app_id: string;
  team: {
    id: string;
    name: string;
  };
  authed_user: {
    id: string;
    scope: string;
    access_token: string;
    token_type: string;
  };
  incoming_webhook?: {
    channel: string;
    channel_id: string;
    configuration_url: string;
    url: string;
  };
  error?: string;
}

/**
 * Slack installation domain model.
 */
export interface SlackInstallation {
  slackInstallationId: string;
  teamId: string;
  teamName: string;
  botUserId: string;
  botAccessToken: string;
  installedByUserId: string;
  appId: string;
  scopes: string[];
  tenantId: string;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Slack helper install domain model.
 */
export interface SlackHelperInstall {
  slackHelperInstallId: string;
  slackInstallationId: string;
  installId: string;
  helperId: string;
  slashCommand: string | null;
  defaultChannelId: string | null;
  isDefault: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Slack slash command payload.
 * @see https://api.slack.com/interactivity/slash-commands
 */
export interface SlackSlashCommand {
  token: string;
  team_id: string;
  team_domain: string;
  enterprise_id?: string;
  enterprise_name?: string;
  channel_id: string;
  channel_name: string;
  user_id: string;
  user_name: string;
  command: string;
  text: string;
  response_url: string;
  trigger_id: string;
  api_app_id: string;
}

/**
 * Slack Events API payload wrapper.
 * @see https://api.slack.com/events-api
 */
export interface SlackEventWrapper {
  token: string;
  team_id: string;
  api_app_id: string;
  event: SlackEvent;
  type: 'event_callback';
  event_id: string;
  event_time: number;
  authorizations?: Array<{
    enterprise_id: string | null;
    team_id: string;
    user_id: string;
    is_bot: boolean;
  }>;
}

/**
 * Slack URL verification challenge.
 * @see https://api.slack.com/events-api#the-events-api__subscribing-to-event-types__events-api-request-urls__request-url-configuration--verification
 */
export interface SlackUrlVerification {
  token: string;
  challenge: string;
  type: 'url_verification';
}

/**
 * Slack event types we handle.
 */
export type SlackEvent = SlackMessageEvent | SlackAppMentionEvent | SlackAppHomeOpenedEvent;

/**
 * Slack message event.
 */
export interface SlackMessageEvent {
  type: 'message';
  subtype?: string;
  channel: string;
  user: string;
  text: string;
  ts: string;
  thread_ts?: string;
  files?: SlackFile[];
}

/**
 * Slack app mention event.
 */
export interface SlackAppMentionEvent {
  type: 'app_mention';
  channel: string;
  user: string;
  text: string;
  ts: string;
  thread_ts?: string;
}

/**
 * Slack app home opened event.
 */
export interface SlackAppHomeOpenedEvent {
  type: 'app_home_opened';
  user: string;
  channel: string;
  tab: 'home' | 'messages';
  event_ts: string;
}

/**
 * Slack file attachment.
 */
export interface SlackFile {
  id: string;
  name: string;
  title: string;
  mimetype: string;
  filetype: string;
  size: number;
  url_private: string;
  url_private_download: string;
  permalink: string;
}

/**
 * Slack interactive payload (button clicks, modals, etc.).
 * @see https://api.slack.com/reference/interaction-payloads
 */
export interface SlackInteractionPayload {
  type: 'block_actions' | 'view_submission' | 'block_suggestion' | 'shortcut' | 'message_action';
  user: {
    id: string;
    username: string;
    name: string;
    team_id: string;
  };
  team: {
    id: string;
    domain: string;
  };
  channel?: {
    id: string;
    name: string;
  };
  trigger_id: string;
  response_url?: string;
  // Used by block_suggestion payloads (external_select)
  action_id?: string;
  block_id?: string;
  value?: string;
  actions?: SlackAction[];
  view?: SlackView;
  message?: SlackMessage;
}

/**
 * Slack action from interactive payload.
 */
export interface SlackAction {
  type: string;
  action_id: string;
  block_id: string;
  value?: string;
  selected_option?: {
    text: { type: string; text: string };
    value: string;
  };
  selected_options?: Array<{
    text: { type: string; text: string };
    value: string;
  }>;
}

/**
 * Slack view (modal) structure.
 */
export interface SlackViewDefinition {
  type: 'modal' | 'home';
  title?: { type: 'plain_text'; text: string };
  submit?: { type: 'plain_text'; text: string };
  close?: { type: 'plain_text'; text: string };
  blocks: SlackBlock[];
  private_metadata?: string;
  callback_id?: string;
}

export interface SlackView extends SlackViewDefinition {
  id: string;
  team_id: string;
  state?: {
    values: Record<string, Record<string, SlackInputValue>>;
  };
}

/**
 * Text object used in blocks.
 */
export interface SlackTextObject {
  type: 'plain_text' | 'mrkdwn';
  text: string;
  emoji?: boolean;
}

/**
 * Context element (text or image).
 */
export interface SlackContextElement {
  type: 'plain_text' | 'mrkdwn' | 'image';
  text?: string;
  alt_text?: string;
  image_url?: string;
  emoji?: boolean;
}

/**
 * Slack block element.
 */
export interface SlackBlock {
  type: string;
  block_id?: string;
  text?: SlackTextObject;
  elements?: SlackBlockElement[] | SlackContextElement[];
  accessory?: SlackBlockElement;
  fields?: Array<{ type: 'plain_text' | 'mrkdwn'; text: string }>;
  // Input blocks (modals)
  label?: SlackTextObject;
  element?: SlackBlockElement;
  optional?: boolean;
  hint?: SlackTextObject;
  dispatch_action?: boolean;
}

/**
 * Slack block element (button, select, etc.).
 */
export interface SlackBlockElement {
  type: string;
  action_id?: string;
  text?: { type: 'plain_text'; text: string; emoji?: boolean };
  value?: string;
  url?: string;
  style?: 'primary' | 'danger';
  placeholder?: SlackTextObject;
  multiline?: boolean;
  initial_value?: string;
  min_query_length?: number;
  options?: SlackSelectOption[];
  initial_option?: SlackSelectOption;
  initial_options?: SlackSelectOption[];
}

/**
 * Slack input value from view submission.
 */
export interface SlackInputValue {
  type: string;
  value?: string;
  selected_option?: { value: string };
  selected_options?: Array<{ value: string }>;
  selected_date?: string;
  selected_time?: string;
}

/**
 * Slack message structure.
 */
export interface SlackMessage {
  type: string;
  text: string;
  ts: string;
  thread_ts?: string;
  user?: string;
  bot_id?: string;
  blocks?: SlackBlock[];
}

/**
 * Slack API response for chat.postMessage.
 */
export interface SlackPostMessageResponse {
  ok: boolean;
  channel: string;
  ts: string;
  message: SlackMessage;
  error?: string;
}

/**
 * Slack response_url payload for async responses.
 */
export interface SlackResponsePayload {
  response_type?: 'in_channel' | 'ephemeral';
  replace_original?: boolean;
  delete_original?: boolean;
  text?: string;
  blocks?: SlackBlock[];
  attachments?: SlackAttachment[];
}

export interface SlackViewResponseClear {
  response_action: 'clear';
}

export interface SlackViewResponseErrors {
  response_action: 'errors';
  errors: Record<string, string>;
}

export interface SlackViewResponseUpdate {
  response_action: 'update' | 'push';
  view: SlackViewDefinition;
}

export type SlackViewResponse =
  | SlackViewResponseClear
  | SlackViewResponseErrors
  | SlackViewResponseUpdate;

export interface SlackSelectOption {
  text: { type: 'plain_text'; text: string; emoji?: boolean };
  value: string;
}

export interface SlackBlockSuggestionResponse {
  options: SlackSelectOption[];
}

export type SlackInteractionResponse =
  | SlackResponsePayload
  | SlackViewResponse
  | SlackBlockSuggestionResponse;

/**
 * Slack attachment (legacy but still useful).
 */
export interface SlackAttachment {
  color?: string;
  fallback?: string;
  pretext?: string;
  author_name?: string;
  author_link?: string;
  title?: string;
  title_link?: string;
  text?: string;
  fields?: Array<{
    title: string;
    value: string;
    short?: boolean;
  }>;
  footer?: string;
  footer_icon?: string;
  ts?: number;
}

/**
 * OAuth state for CSRF protection.
 */
export interface SlackOAuthState {
  tenantId: string;
  userId: string;
  nonce: string;
  expiresAt: number;
}

/**
 * Slack run context for tracking runs triggered from Slack.
 */
export interface SlackRunContext {
  teamId: string;
  channelId: string;
  userId: string;
  responseUrl: string;
  threadTs?: string;
  triggerId?: string;
}
