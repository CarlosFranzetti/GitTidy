CREATE TABLE IF NOT EXISTS gittidy_scores (
  account bigint NOT NULL,
  repo bigint NOT NULL,
  revision varchar(32) NOT NULL,
  words integer NOT NULL,
  PRIMARY KEY (account, repo)
);
REVOKE ALL ON gittidy_scores FROM PUBLIC;
