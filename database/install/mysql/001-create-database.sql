-- ULLMS: create the database (MySQL 8.0+ / MariaDB 10.4+).
-- phpMyAdmin (XAMPP / WAMP): Import this file first. Then click the new "ullms" database on the left and Import 002-schema.sql and 003-seed-data.sql.
-- Using another database name? Change "ullms" below and DB_NAME in ullms.conf / .env.
-- Safe to run again: nothing is dropped and existing data is never touched.
CREATE DATABASE IF NOT EXISTS `ullms` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `ullms`;
