PRAGMA defer_foreign_keys=TRUE;
CREATE TABLE clubs (
  club_id TEXT PRIMARY KEY,
  secret_hash TEXT NOT NULL,
  club_name TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE club_players (
  club_id TEXT NOT NULL,
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  present INTEGER NOT NULL DEFAULT 1,
  wait INTEGER NOT NULL DEFAULT 1,
  late_offset INTEGER NOT NULL DEFAULT 0,
  last_seq INTEGER NOT NULL DEFAULT 0,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, player_id)
);
CREATE TABLE club_matches (
  club_id TEXT NOT NULL,
  match_id TEXT NOT NULL,
  match_date TEXT NOT NULL,
  round_num INTEGER NOT NULL DEFAULT 1,
  court_num INTEGER,
  status TEXT NOT NULL DEFAULT 'queued',
  a_json TEXT NOT NULL,
  b_json TEXT NOT NULL,
  sa INTEGER,
  sb INTEGER,
  win_side TEXT,
  deleted INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (club_id, match_id)
);
CREATE TABLE club_meta (
  club_id TEXT PRIMARY KEY,
  lang TEXT NOT NULL DEFAULT 'vi',
  courts INTEGER NOT NULL DEFAULT 1,
  auto_draw INTEGER NOT NULL DEFAULT 1,
  rebalance_q INTEGER NOT NULL DEFAULT 1,
  match_mode TEXT NOT NULL DEFAULT 'random',
  bill_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
