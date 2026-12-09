-- ULLMS: the PostgreSQL database itself.
-- The command  npm run setup:db  creates it for you when it is missing (a local PostgreSQL where your user may create databases).
-- By hand, once, as a PostgreSQL superuser:   CREATE DATABASE ullms;      then run 002-schema.sql inside it.
-- Supabase and other hosts create the database for you: skip this file.
-- (This file runs no change on purpose, so it is safe in any order.)
SELECT 1;
