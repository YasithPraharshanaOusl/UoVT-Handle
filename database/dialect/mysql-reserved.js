// Words that MySQL / MariaDB reserve but PostgreSQL lets a query use as a plain name (a column called  change, a CTE called  before).
// The application writes PostgreSQL SQL, so such a name arrives unquoted; the translator puts backticks around it.
// A word is listed only when the PostgreSQL SQL of this app never uses it as syntax (SELECT / INSERT / UPDATE / DELETE keywords are NOT here).
// Window and ranking function names (RANK, LEAD ...) are quoted only when they are not followed by "(", so a call still works.
export const MYSQL_ONLY_RESERVED = new Set([
    'ACCESSIBLE', 'ASENSITIVE', 'BEFORE', 'CALL', 'CHANGE', 'CONDITION', 'CONTINUE', 'CURSOR', 'DATABASES', 'DELAYED', 'DESCRIBE', 'DETERMINISTIC', 'DISTINCTROW',
    'DUAL', 'EACH', 'ELSEIF', 'EMPTY', 'ENCLOSED', 'ESCAPED', 'EXIT', 'EXPLAIN', 'FULLTEXT', 'FUNCTION', 'GENERATED', 'GET', 'GROUPS', 'HIGH_PRIORITY', 'INDEX',
    'INFILE', 'INOUT', 'INSENSITIVE', 'ITERATE', 'KEY', 'KEYS', 'KILL', 'LEAVE', 'LINEAR', 'LINES', 'LOAD', 'LOCK', 'LONG', 'LOOP', 'LOW_PRIORITY', 'MAXVALUE',
    'OPTIMIZE', 'OPTION', 'OPTIONALLY', 'OUT', 'OUTFILE', 'PURGE', 'READ', 'READS', 'RELEASE', 'RENAME', 'REPEAT', 'REQUIRE', 'RESIGNAL', 'REVOKE', 'RLIKE',
    'SCHEMA', 'SCHEMAS', 'SENSITIVE', 'SHOW', 'SIGNAL', 'SPATIAL', 'SPECIFIC', 'SSL', 'STORED', 'STRAIGHT_JOIN', 'SYSTEM', 'TERMINATED', 'TRIGGER',
    'UNDO', 'UNLOCK', 'UNSIGNED', 'USAGE', 'USE', 'VIRTUAL', 'WHILE', 'WRITE', 'ZEROFILL', 'ROW', 'ROWS'
]);

/** Window / ranking function names: reserved as names, fine as calls. */
export const MYSQL_RESERVED_FUNCTIONS = new Set(['CUME_DIST', 'DENSE_RANK', 'FIRST_VALUE', 'LAG', 'LAST_VALUE', 'LEAD', 'NTH_VALUE', 'NTILE', 'PERCENT_RANK', 'RANK', 'ROW_NUMBER', 'CUBE']);

/** True when this (upper-case) word must be quoted to be used as a name; `isCall` = it is followed by "(". */
export function mustQuote(upper, isCall) {
    if (MYSQL_ONLY_RESERVED.has(upper)) return true;
    return !isCall && MYSQL_RESERVED_FUNCTIONS.has(upper);
}
