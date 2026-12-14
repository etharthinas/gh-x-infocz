import sys, csv; sys.path.insert(0,'scripts')
from db import connect
c=connect()
B='baseline-2026-10'
rows = c.execute("""
with r as (select id, query_id, engine, run_no %% 2 half, infocz_mentioned from responses where batch=%s),
cit as (select response_id, bool_or(is_infocz) infocz_cited, count(*) n_cit from citations group by 1),
men as (select m.response_id, array_agg(distinct e.name) filter (where e.role='competitor') comps,
               bool_or(e.role='self') self_m from response_mentions m join entities e on e.id=m.entity_id group by 1)
select q.id, q.market, q.industry, q.awareness_stage, q.anchor_type, q.constraint_type, q.template, q.query_text,
       r.engine, r.half, count(*) n, sum(coalesce(r.infocz_mentioned,false)::int) ment, sum(coalesce(cit.infocz_cited,false)::int) cited,
       avg(coalesce(cit.n_cit,0)) avg_cit,
       string_agg(array_to_string(men.comps,'|'), ';') comps
from queries q join r on r.query_id=q.id left join cit on cit.response_id=r.id left join men on men.response_id=r.id
where q.origin='seed' and q.is_active
group by q.id, r.engine, r.half order by q.id, r.engine, r.half""", (B,)).fetchall()
w=csv.writer(open('/tmp/qfeat2.csv','w')); w.writerow(['id','market','industry','stage','anchor','constraint','template','text','engine','half','n','ment','cited','avg_cit','comps'])
w.writerows(rows); print(len(rows))
