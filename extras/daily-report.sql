CREATE TABLE smart_desk.daily_reports (
 period date PRIMARY KEY, started_at timestamptz NOT NULL DEFAULT now(), execution text NOT NULL,
 facts jsonb NOT NULL, sent_at timestamptz, smtp_id text
);
REVOKE ALL ON smart_desk.daily_reports FROM PUBLIC;
CREATE FUNCTION smart_desk.claim_daily_report(run_id text) RETURNS SETOF jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE day date := (now() AT TIME ZONE 'Europe/Sofia')::date-1; result jsonb;
BEGIN
 WITH tickets AS (SELECT status,urgency,department FROM public.ssd_tickets
    WHERE created_at >= day::timestamp AT TIME ZONE 'Europe/Sofia'
      AND created_at < (day+1)::timestamp AT TIME ZONE 'Europe/Sofia'),
 states AS (SELECT status,count(*) n FROM tickets GROUP BY status),
 teams AS (SELECT coalesce(department,'Неопределен') dept,count(*) n FROM tickets GROUP BY 1)
 SELECT jsonb_build_object('day',day,'total',(SELECT count(*) FROM tickets),
  'high',(SELECT count(*) FROM tickets WHERE urgency='High'),
  'by_status',coalesce((SELECT jsonb_object_agg(status,n) FROM states),'{}'),
  'by_department',coalesce((SELECT jsonb_object_agg(dept,n) FROM teams),'{}')) INTO result;
 INSERT INTO smart_desk.daily_reports(period,execution,facts) VALUES(day,left(run_id,50),result)
 ON CONFLICT DO NOTHING;
 IF FOUND THEN RETURN NEXT result; END IF;
END $$;
CREATE FUNCTION smart_desk.accept_daily_report(day date, run_id text, mid text) RETURNS boolean
LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 WITH saved AS (UPDATE smart_desk.daily_reports SET sent_at=now(),smtp_id=left(mid,512)
 WHERE period=day AND execution=run_id AND sent_at IS NULL AND length(mid)>0 RETURNING 1)
 SELECT EXISTS(SELECT FROM saved)
$$;
REVOKE ALL ON FUNCTION smart_desk.claim_daily_report(text),smart_desk.accept_daily_report(date,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION smart_desk.claim_daily_report(text),smart_desk.accept_daily_report(date,text,text) TO ssd_exam_insights;
