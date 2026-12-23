\getenv reader READER_PASSWORD
\getenv host APP_PASSWORD
CREATE ROLE reporter LOGIN PASSWORD :'reader';
ALTER ROLE reporter SET default_transaction_read_only = on;
GRANT SELECT (team_id,action) ON activity_logs TO reporter;
CREATE ROLE starter LOGIN PASSWORD :'host';
GRANT SELECT ON users, teams, team_members, activity_logs TO starter;
GRANT INSERT ON activity_logs TO starter;
GRANT USAGE ON SEQUENCE activity_logs_id_seq TO starter;
INSERT INTO teams(name) VALUES ('Acme'), ('Beta');
INSERT INTO team_members(user_id,team_id,role) VALUES (1,1,'owner'),(2,2,'owner'),(3,1,'member');
INSERT INTO activity_logs(team_id,user_id,action)
VALUES (1,1,'CREATE_TEAM'),(1,1,'UPDATE_ACCOUNT'),(1,1,'UPDATE_ACCOUNT'),(2,2,'CREATE_TEAM');
