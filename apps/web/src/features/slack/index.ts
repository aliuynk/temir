/**
 * Slack Integration Feature Module
 *
 * Provides Slack integration functionality including:
 * - OAuth flow for connecting workspaces
 * - Installation management
 * - Helper configuration for slash commands
 * - @mention and DM handling (via default helpers)
 */

// Components
export {
  SlackConnectButton,
  SlackIcon,
  InstallationCard,
  InstallationCardSkeleton,
  DisconnectDialog,
  AddHelperModal,
  OAuthCallbackHandler,
  SlackIntegrationPage,
} from './components';

// Hooks
export {
  slackKeys,
  useSlackInstallations,
  useSlackInstallation,
  useConfigureSlackHelper,
  useUpdateSlackHelper,
  useRemoveSlackHelper,
  useDisconnectSlack,
  useHasSlackInstallation,
  usePrimarySlackInstallation,
  useInvalidateSlackQueries,
} from './hooks';


