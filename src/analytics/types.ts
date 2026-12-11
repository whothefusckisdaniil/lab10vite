/**
 * Product analytics: what each event carries. Only coarse, anonymous facts
 * about the action — never a Steam / Dota ID, a match ID, a nickname or the
 * heroes of a particular draft.
 */

/** 'all' or a position 1–5. */
export type PositionProp = 'all' | '1' | '2' | '3' | '4' | '5';
/** The site's rank group, lower-case ('all', 'herald_guardian', …, 'divine_immortal'). */
export type RankProp = string;
/** Match Review → Your Next Focus · Player vs Player → insights · Match Summary → the personal review. */
export type RecommendationType = 'next_focus' | 'player_insight' | 'match_review';
export type FeedbackReason = 'wrong_data' | 'missing_context' | 'unclear' | 'irrelevant' | 'other';
export type MomentKindProp = 'fight' | 'roshan' | 'push' | 'swing' | 'death';
/** Where Share was pressed: a Key Moments card, the moment opened in Analysis, the shared moment itself. */
export interface MomentShareProps { kind: MomentKindProp; surface: 'moments' | 'analysis' | 'shared' }
export type ShareSurface = 'draft' | 'match' | 'profile';

export interface EventProps {
  /** Counterpick recommendations shown for a draft (debounced, once per draft). */
  draft_results_viewed: {
    position: PositionProp;
    rank: RankProp;
    enemyCount: number;
    allyCount: number;
    banCount: number;
    /** Results built from the player's own pool. */
    pool: boolean;
  };
  /** The match analysis rendered (data loaded, parsed or shown without parse). */
  match_analysis_loaded: {
    parsed: boolean;
    /** Centred on one player or the whole match. */
    perspective: 'player' | 'match';
    /** How the match was opened. */
    source: 'recent' | 'input' | 'link';
    mode: 'ranked' | 'all_pick' | 'turbo' | 'other';
  };
  /** A player profile loaded successfully. */
  player_profile_loaded: {
    visibility: 'open' | 'limited';
    /** Medal name or 'none'. */
    rank: string;
    isMe: boolean;
    /** Served from the cache because the service was down. */
    stale: boolean;
    source: 'saved' | 'input' | 'search' | 'link';
  };
  /** "My pool" recommendations shown (once per switch-on). */
  my_pool_applied: {
    position: PositionProp;
    rank: RankProp;
    /** Heroes in the pool, bucketed. */
    poolSize: '<10' | '10-19' | '20-39' | '40+';
    lowData: boolean;
  };
  /** The statistical build of a hero shown (once per hero, position and rank). */
  hero_build_viewed: {
    position: PositionProp;
    rank: RankProp;
  };
  /** A key moment of the match summary opened (its slide shown). */
  key_moment_opened: {
    kind: 'fight' | 'roshan' | 'push' | 'swing' | 'death';
    /** Where it was opened: the summary's top three, the Key Moments feed, or a review note's timecode. */
    surface: 'summary' | 'feed' | 'review' | 'shared' | 'map';
    /** Its place in the list as shown when clicked (1-based): with the feed's filter and order applied. */
    rank: number;
    /** The feed's filter at the click (surface 'feed' only). */
    filter?: 'all' | 'mine' | 'teamfight' | 'objective' | 'death' | 'economy';
  };
  /** A code error in the browser (uncaught, an unhandled rejection, a crash an error boundary caught). Words only: no IDs, links or stack. */
  app_error: {
    kind: 'error' | 'rejection' | 'boundary';
    /** The error's class ("TypeError"). */
    type: string;
    /** Bundle file and line ("MatchPage-ab12.js:3"). */
    where: string;
    page: 'main' | 'match' | 'profile';
    /** The message with digits, links and quoted values cut, ≤ 40 characters. */
    text: string;
  };
  /** The Share window of one key moment opened. */
  moment_share_opened: MomentShareProps;
  /** Its link copied (only when the copy worked). */
  moment_share_link_copied: MomentShareProps;
  /** Its card (PNG 1200×630) saved. */
  moment_share_image_downloaded: MomentShareProps;
  /** Sent through the device's share menu (not when cancelled). */
  moment_share_native: MomentShareProps;
  /** A shared moment link opened: found as is, a moment moved a little (nearest), or not there. */
  /** The match map was opened (once per match view). Parsed: the replay places anything on it. */
  match_map_opened: { parsed: boolean };
  /** A marker on the match map opened: which kind of event, and from where (the map or its timeline). */
  /** A player picked on the match map: own = the player the viewer chose as themselves. */
  match_map_player_picked: { own: boolean };
  match_map_event_opened: { kind: 'fight' | 'kill' | 'obs' | 'sen' | 'building' | 'roshan'; from: 'map' | 'timeline' };
  shared_moment_opened: {
    kind: MomentKindProp | 'unknown';
    status: 'exact' | 'nearest' | 'missing';
  };
  /**
   * A rating of one of the site's conclusions (Was this useful? Yes / No + why).
   * Once per recommendation in a page session. Words only: never the match,
   * the player, the heroes or a free-text comment.
   */
  recommendation_feedback_submitted: {
    recommendationType: RecommendationType;
    /** Which conclusion of that type: the focus metric, the verdict, the insight kind. */
    variant: string;
    rating: 'positive' | 'negative';
    /** Why not (negative only; absent when skipped). */
    reason?: FeedbackReason;
  };
  /** Wrapped: the page opened — from the home banner, a shared link or typed directly. */
  wrapped_opened: { from: 'home' | 'link' | 'direct' };
  /** Wrapped: a story started. own = the viewer's own profile (Steam sign-in or marked as theirs). */
  wrapped_started: { mode: 'all' | 'normal' | 'turbo'; own: boolean; music: boolean; stale: boolean };
  /** Wrapped: a screen shown (its kind, never its numbers). */
  wrapped_slide_viewed: {
    slide:
      | 'intro' | 'section' | 'grind' | 'main' | 'strength' | 'best' | 'rhythm' | 'legendary' | 'rivals' | 'evolution' | 'legacy'
      | 'quizMore' | 'quizHero' | 'kda' | 'damage' | 'economy' | 'pool' | 'months' | 'heroFacts' | 'items' | 'clock'
      | 'moments' | 'marathon' | 'squad' | 'typical' | 'badges';
    index: number;
  };
  /** Wrapped: the last screen reached. */
  wrapped_completed: { mode: 'all' | 'normal' | 'turbo'; slides: number };
  /** Wrapped: a poster or one screen's card saved / shared, or the link copied — only when it succeeded. */
  wrapped_shared: { kind: 'image' | 'native' | 'link' | 'slide'; format: 'story' | 'post' | 'none' };
  /** Wrapped: a duel with another player's year shown — only how it ended, never who. */
  wrapped_compared: { result: 'win' | 'loss' | 'draw' };
  /** A link copied or a card image saved / shared — only when it succeeded. */
  share_created: {
    surface: ShareSurface;
    kind: 'link' | 'image';
    /** Image size; 'none' for links. */
    format: 'story' | 'post' | 'none';
  };
}

export type EventName = keyof EventProps;

/** A provider behind trackEvent(): PostHog today, anything tomorrow. */
export interface AnalyticsProvider {
  name: string;
  track(event: EventName, props: Record<string, string | number | boolean>): void;
}
