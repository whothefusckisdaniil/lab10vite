import type { EventName, EventProps } from './types';

/**
 * Every event LASTPICK may send and the only keys it may carry. trackEvent()
 * drops anything else at runtime, so a stray property (an ID, a nickname)
 * can never reach a provider even if a caller passes it by mistake.
 */
export const EVENTS: { [E in EventName]: readonly (keyof EventProps[E])[] } = {
  draft_results_viewed: ['position', 'rank', 'enemyCount', 'allyCount', 'banCount', 'pool'],
  match_analysis_loaded: ['parsed', 'perspective', 'source', 'mode'],
  player_profile_loaded: ['visibility', 'rank', 'isMe', 'stale', 'source'],
  my_pool_applied: ['position', 'rank', 'poolSize', 'lowData'],
  hero_build_viewed: ['position', 'rank'],
  share_created: ['surface', 'kind', 'format'],
  key_moment_opened: ['kind', 'surface', 'rank', 'filter'],
  moment_share_opened: ['kind', 'surface'],
  moment_share_link_copied: ['kind', 'surface'],
  moment_share_image_downloaded: ['kind', 'surface'],
  moment_share_native: ['kind', 'surface'],
  shared_moment_opened: ['kind', 'status'],
  match_map_opened: ['parsed'],
  match_map_event_opened: ['kind', 'from'],
  match_map_player_picked: ['own'],
  recommendation_feedback_submitted: ['recommendationType', 'variant', 'rating', 'reason'],
  app_error: ['kind', 'type', 'where', 'page', 'text'],
  wrapped_opened: ['from'],
  wrapped_started: ['mode', 'own', 'music', 'stale'],
  wrapped_slide_viewed: ['slide', 'index'],
  wrapped_completed: ['mode', 'slides'],
  wrapped_shared: ['kind', 'format'],
  wrapped_compared: ['result'],
};

export const EVENT_NAMES = Object.keys(EVENTS) as EventName[];
