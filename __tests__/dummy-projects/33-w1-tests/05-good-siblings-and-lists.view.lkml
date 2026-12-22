view: 05_good {
  sql_table_name: t ;;

  # comment before sibling block
  dimension: id {
    primary_key: yes
    sql: ${TABLE}.id ;;
    link: {
      label: "One"
      url: "https://example.com/1"
    }
    link: {
      label: "Two"
      url: "https://example.com/2"
    }
  }

  dimension_group: created {
    type: time
    timeframes: [
    raw,
      date,
      week
    ]
  }

  measure: filtered_count {
    type: count
    filters: [
      id: "1",
      created_date: "today"
    ]
  }
}

view: 05_good_second {
  label: "Second View"
  derived_table: {
    sql: SELECT 1 ;;
  }
}
