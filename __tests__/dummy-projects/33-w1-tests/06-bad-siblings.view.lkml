view: 06_bad_siblings {
  sql_table_name: t ;;
  dimension: bad_scalar {
    primary_key: yes
sql: ${TABLE}.id ;;
  }
    dimension: bad_overindented {
      sql: ${TABLE}.x ;;
    }
}
