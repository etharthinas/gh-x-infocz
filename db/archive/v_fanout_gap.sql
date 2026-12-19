-- 2026-12-19에 analysis.fanout_result와 함께 지운 뷰. repo에 정의가 없어서 DB에서 뽑아 남겨 둔다.
create view analysis.v_fanout_gap as
 WITH res AS (
         SELECT fr.response_id,
            fr.url,
            fr.fanout_query_id,
            fr."position",
            fr.domain,
            fr.entity_id,
            fr.cited,
            r.batch,
            r.query_id,
            e.role::text AS role
           FROM analysis.fanout_result fr
             JOIN responses r ON r.id = fr.response_id
             LEFT JOIN entities e ON e.id = fr.entity_id
        )
 SELECT st.batch,
    q.id AS query_id,
    q.query_text,
    q.language,
    q.market::text AS market,
    q.industry::text AS industry,
    q.awareness_stage::text AS awareness_stage,
    q.anchor_type::text AS anchor_type,
    q.constraint_type::text AS constraint_type,
    st.responses,
    st.search_rate,
    st.j_exact,
    st.j_tokens,
    ( SELECT count(*) AS count
           FROM analysis.v_fanout_use u
          WHERE u.batch = st.batch AND u.seed_id = q.id) AS fanout_uses,
    ( SELECT count(DISTINCT u.fanout_id) AS count
           FROM analysis.v_fanout_use u
          WHERE u.batch = st.batch AND u.seed_id = q.id) AS fanout_unique,
    ( SELECT count(*) AS count
           FROM res
          WHERE res.batch = st.batch AND res.query_id = q.id) AS results,
    ( SELECT count(*) AS count
           FROM res
          WHERE res.batch = st.batch AND res.query_id = q.id AND res.role = 'self'::text) AS infocz_retrieved,
    ( SELECT count(*) AS count
           FROM res
          WHERE res.batch = st.batch AND res.query_id = q.id AND res.role = 'self'::text AND res.cited) AS infocz_cited,
    ( SELECT count(*) AS count
           FROM res
          WHERE res.batch = st.batch AND res.query_id = q.id AND res.role = 'competitor'::text) AS competitor_retrieved,
    ( SELECT count(*) AS count
           FROM res
          WHERE res.batch = st.batch AND res.query_id = q.id AND res.role = 'competitor'::text AND res.cited) AS competitor_cited,
    ( SELECT string_agg(((t.d || ' ('::text) || t.n) || ')'::text, ', '::text ORDER BY t.n DESC, t.d) AS string_agg
           FROM ( SELECT res.domain AS d,
                    count(*) AS n
                   FROM res
                  WHERE res.batch = st.batch AND res.query_id = q.id
                  GROUP BY res.domain
                  ORDER BY (count(*)) DESC, res.domain
                 LIMIT 5) t) AS top_domains,
    ( SELECT string_agg(((x.t || ' ('::text) || x.n) || ')'::text, ' | '::text ORDER BY x.n DESC, x.t) AS string_agg
           FROM ( SELECT u.fanout_text AS t,
                    count(*) AS n
                   FROM analysis.v_fanout_use u
                  WHERE u.batch = st.batch AND u.seed_id = q.id
                  GROUP BY u.fanout_text
                  ORDER BY (count(*)) DESC, u.fanout_text
                 LIMIT 5) x) AS top_fanouts,
    ( SELECT string_agg(((x.t || ' ('::text) || x.n) || ')'::text, ', '::text ORDER BY x.n DESC, x.t) AS string_agg
           FROM ( SELECT a.a AS t,
                    count(*) AS n
                   FROM analysis.v_fanout_use u,
                    LATERAL unnest(u.added_terms) a(a)
                  WHERE u.batch = st.batch AND u.seed_id = q.id
                  GROUP BY a.a
                  ORDER BY (count(*)) DESC, a.a
                 LIMIT 10) x) AS top_added_terms
   FROM analysis.v_fanout_stability st
     JOIN queries q ON q.id = st.query_id;
