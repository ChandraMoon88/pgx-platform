-- Pure schema DDL snapshot for Alembic revision 011 empty-database bootstrap.
-- Executed ONLY when base schemas/tables (e.g. cpic.gene, public.samples) do not exist.
-- Contains ZERO rows, ZERO patient data, and ZERO credentials.

--
-- PostgreSQL database dump
--


-- Dumped from database version 18.3
-- Dumped by pg_dump version 18.3


--
-- Name: cpic; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS cpic;


--
-- Name: maintenance; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA IF NOT EXISTS maintenance;


--
-- Name: pg_trgm; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA public;


--
-- Name: EXTENSION pg_trgm; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_trgm IS 'text similarity measurement and index searching based on trigrams';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: change_log_lookup_release(); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.change_log_lookup_release() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
    if tg_op = 'UPDATE'
        and new.type is not distinct from old.type
        and new.entityid is not distinct from old.entityid
        and new.date is not distinct from old.date
        and new.note is not distinct from old.note then
        -- content unchanged, keep whatever release is already assigned
        return new;
    end if;

    if tg_op = 'INSERT' and new.deployedrelease is not null then
        return new;
    end if;

    select r.deployedrelease into new.deployedrelease
    from change_log_release r
    where r.type = new.type
      and coalesce(r.entityid, '') = coalesce(new.entityid, '')
      and r.date = new.date
      and r.note = new.note;
    return new;
end;
$$;


--
-- Name: clinpgx_guideline_alleles(text); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.clinpgx_guideline_alleles(clinpgxdrugid text) RETURNS TABLE(genesymbol text, chr text, lookupmethod text, alleles text[])
    LANGUAGE sql STABLE
    AS $$
select
    a.genesymbol,
    g.chr,
    g.lookupmethod,
    array_agg(distinct a.name order by a.name) as alleles
from allele a join gene g on a.genesymbol=g.symbol
where
    a.clinicalfunctionalstatus is not null
  and g.lookupmethod!='ALLELE_STATUS'
  and a.genesymbol in (
    select distinct jsonb_object_keys(p.lookupkey) as genes
    from recommendation p join guideline g on p.guidelineid = g.id join drug d on p.drugid=d.drugid
    where d.clinpgxid= clinpgxdrugid
)
group by a.genesymbol, g.chr, g.lookupmethod
union all
select
    g.symbol as genesymbol,
    g.chr,
    g.lookupmethod,
    array_agg(distinct a.value order by a.value) as alleles
from
    recommendation r
        join drug d on r.drugid = d.drugid,
    jsonb_each_text(r.lookupkey) a
        join gene g on (a.key=g.symbol)
where
    r.allelestatus is not null
  and g.lookupmethod='ALLELE_STATUS'
  and d.clinpgxid= clinpgxdrugid
  and upper(a.value) != 'NO RESULT'
group by g.symbol, g.chr, g.lookupmethod
$$;


--
-- Name: FUNCTION clinpgx_guideline_alleles(clinpgxdrugid text); Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON FUNCTION cpic.clinpgx_guideline_alleles(clinpgxdrugid text) IS 'For a given ClinPGx drug ID, list the alleles that are options for looking up recommendations';


--
-- Name: clinpgx_guideline_recommendation(text, text); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.clinpgx_guideline_recommendation(clinpgxdrugid text, lookupkeyarg text) RETURNS TABLE(drugname text, recommendationid integer, implications jsonb, drugrecommendation text, classification text, phenotypes jsonb, activityscore jsonb, allelestatus jsonb, population text, comments text)
    LANGUAGE sql STABLE
    AS $$
select
    d.name as drugname,
    r.id as recommendationid,
    r.implications,
    r.drugrecommendation,
    r.classification,
    r.phenotypes,
    r.activityscore,
    r.allelestatus,
    r.population,
    r.comments
from recommendation r join drug d on r.drugid = d.drugid join guideline g on r.guidelineid = g.id
where lookupkey <@ (
    select jsonb_object_agg(a.key, coalesce(d.lookupkey -> a.key, a.value)) as lookup
    from
        json_each(lookupkeyArg::json) a
            left join diplotype d on (d.diplotypekey=jsonb_build_object(a.key, a.value))
)
  and d.clinpgxid=clinpgxdrugid
$$;


--
-- Name: FUNCTION clinpgx_guideline_recommendation(clinpgxdrugid text, lookupkeyarg text); Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON FUNCTION cpic.clinpgx_guideline_recommendation(clinpgxdrugid text, lookupkeyarg text) IS 'For a given ClinPGx guideline and genotype lookup JSON key, give the matching recommendations';


--
-- Name: increment_version(); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.increment_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  new.version := new.version + 1;
  return new;
END;
$$;


--
-- Name: cpic_id; Type: SEQUENCE; Schema: cpic; Owner: -
--

CREATE SEQUENCE cpic.cpic_id
    START WITH 110000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;




--
-- Name: drug; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.drug (
    drugid character varying(20) NOT NULL,
    name text NOT NULL,
    clinpgxid character varying(20),
    rxnormid character varying(20),
    drugbankid character varying(20),
    atcid text[],
    umlscui character varying(20),
    flowchart text,
    version integer DEFAULT 1,
    guidelineid integer
);


--
-- Name: TABLE drug; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.drug IS 'A clinically-used drug.';


--
-- Name: COLUMN drug.drugid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.drugid IS 'A unique identifier for this drug in the form "source:id" where source is some outside knowledge resource and id is their identifier, primary key';


--
-- Name: COLUMN drug.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.name IS 'The generic name for this drug, lower-cased, required';


--
-- Name: COLUMN drug.clinpgxid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.clinpgxid IS 'The ClinPGx ID for this drug, optional';


--
-- Name: COLUMN drug.rxnormid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.rxnormid IS 'The RxNorm ID for this drug, optional';


--
-- Name: COLUMN drug.drugbankid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.drugbankid IS 'The DrugBank ID for this drug, optional';


--
-- Name: COLUMN drug.atcid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.atcid IS 'One or more ATC IDs for this drug in an array, optional';


--
-- Name: COLUMN drug.umlscui; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.umlscui IS 'The UMLS Concept Unique ID for this drug, optional';


--
-- Name: COLUMN drug.flowchart; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.flowchart IS 'URL for the flow chart image of this drug';


--
-- Name: COLUMN drug.guidelineid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.drug.guidelineid IS 'The guideline this drug is part of a guideline, null means not a part of any guideline';


--
-- Name: guideline; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.guideline (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    version integer DEFAULT 1,
    name text NOT NULL,
    url text,
    genes text[],
    notesonusage text,
    clinpgxid text
);


--
-- Name: TABLE guideline; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.guideline IS 'A guideline for a drug or group of drugs';


--
-- Name: COLUMN guideline.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.id IS 'A synthetic numerical ID, primary key';


--
-- Name: COLUMN guideline.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.version IS 'The version number, iterates on modification';


--
-- Name: COLUMN guideline.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.name IS 'The name (title) of this guideline, required';


--
-- Name: COLUMN guideline.url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.url IS 'The URL of this guideline on the cpicpgx.org domain, optional';


--
-- Name: COLUMN guideline.genes; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.genes IS 'The subject genes of this guideline';


--
-- Name: COLUMN guideline.notesonusage; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.notesonusage IS 'Notes about using a particular guideline within this system. This may include. You may find information here when data for a guideline seems missing or incomplete.';


--
-- Name: COLUMN guideline.clinpgxid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline.clinpgxid IS 'The accession ID in ClinPGx for the guideline';


--
-- Name: recommendation; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.recommendation (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    guidelineid integer,
    drugid character varying(20),
    implications jsonb,
    drugrecommendation text,
    classification character varying(20),
    phenotypes jsonb,
    activityscore jsonb,
    allelestatus jsonb,
    lookupkey jsonb,
    population text,
    comments text,
    version integer DEFAULT 1,
    dosinginformation boolean DEFAULT false,
    alternatedrugavailable boolean DEFAULT false,
    otherprescribingguidance boolean DEFAULT false
);


--
-- Name: TABLE recommendation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.recommendation IS 'Recommendations for a gene result pulled from a guideline';


--
-- Name: COLUMN recommendation.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN recommendation.guidelineid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.guidelineid IS 'The guideline this recommendation appears in';


--
-- Name: COLUMN recommendation.drugid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.drugid IS 'The drug this recommendation is for';


--
-- Name: COLUMN recommendation.implications; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.implications IS 'Implications for phenotypic measures, this is a JSON mapping of gene to implication';


--
-- Name: COLUMN recommendation.drugrecommendation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.drugrecommendation IS 'Dosing or therapeutic recommendations, depending on particular drug';


--
-- Name: COLUMN recommendation.classification; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.classification IS 'Classification of recommendations, described in supplementary meterial';


--
-- Name: COLUMN recommendation.phenotypes; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.phenotypes IS 'Phenotypes that this recommendation applies to, this is a JSON mapping of gene to phenotype';


--
-- Name: COLUMN recommendation.activityscore; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.activityscore IS 'Activity score that this recommendation applies to, this is a JSON mapping of gene to score value';


--
-- Name: COLUMN recommendation.allelestatus; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.allelestatus IS 'Whether or not an allele is present, used mainly for HLA genes, and used for recommendation lookups. This is a JSON mapping of gene to allele status (positive/negative)';


--
-- Name: COLUMN recommendation.lookupkey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.lookupkey IS 'A key to use for finding a specific recommendation. Made of a JSON object of gene symbol to key value. The key value can be one of phenotype, activity score, or allele status depending on the gene.';


--
-- Name: COLUMN recommendation.population; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.population IS 'The population this recommendation is applicable to';


--
-- Name: COLUMN recommendation.comments; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.comments IS 'Optional comments about the recommendation';


--
-- Name: COLUMN recommendation.dosinginformation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.dosinginformation IS 'The guideline recommends a dose adjustment based on genetic variants or phenotypes (e.g. "poor metabolizers") as a primary course of action. However, the guideline may also describe extenuating circumstances where this action is not appropriate.';


--
-- Name: COLUMN recommendation.alternatedrugavailable; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.alternatedrugavailable IS 'The guideline recommends that an alternate drug be selected for patients based on genetic variants or phenotypes (e.g. "poor metabolizers") as a primary course of action. However, the guideline may also describe extenuating circumstances where this action is not appropriate.';


--
-- Name: COLUMN recommendation.otherprescribingguidance; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.recommendation.otherprescribingguidance IS 'The guideline and other prescribing guidance not described as either dose adjustment or alternate drug.';


--
-- Name: recommendation_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.recommendation_view AS
 SELECT r.id AS recommendationid,
    r.lookupkey,
    d.name AS drugname,
    g.name AS guidelinename,
    g.url AS guidelineurl,
    r.implications,
    r.drugrecommendation,
    r.classification,
    r.phenotypes,
    r.activityscore,
    r.population,
    r.comments
   FROM ((cpic.recommendation r
     JOIN cpic.drug d ON (((r.drugid)::text = (d.drugid)::text)))
     JOIN cpic.guideline g ON ((r.guidelineid = g.id)));


--
-- Name: VIEW recommendation_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.recommendation_view IS 'A view to help find recommendation data when querying by the lookupKey';


--
-- Name: recommendation_lookup(text); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.recommendation_lookup(diplotypelookup text) RETURNS SETOF cpic.recommendation_view
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
select * from cpic.recommendation_view where lookupkey <@ (
    select jsonb_object_agg(key, value) as lookupkey
    from (select lookupkey from cpic.diplotype where diplotypekey <@ diplotypelookup::jsonb) x,
        json_each(x.lookupkey)
)
$$;


--
-- Name: FUNCTION recommendation_lookup(diplotypelookup text); Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON FUNCTION cpic.recommendation_lookup(diplotypelookup text) IS 'This function helps translate diplotypes into recommendation data. This relies on the recommendation_view to gather and filter relevant information. The diplotypelookup parameter is a JSON object of gene symbol to JSON allele representation.';


--
-- Name: test_alert; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.test_alert (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    population text,
    cdscontext text NOT NULL,
    genes text[],
    phenotype jsonb,
    activityscore jsonb,
    allelestatus jsonb,
    lookupkey jsonb,
    drugid character varying(20),
    alerttext text[] NOT NULL,
    version integer DEFAULT 1
);


--
-- Name: TABLE test_alert; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.test_alert IS 'Example CDS test alert language';


--
-- Name: COLUMN test_alert.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.id IS 'A synthetic numerical ID, primary key';


--
-- Name: COLUMN test_alert.population; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.population IS 'The population this test alert is applicable to: general, adult, pediatrics, unspecified';


--
-- Name: COLUMN test_alert.cdscontext; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.cdscontext IS 'This should be either "Pre-test", "Post-test" or "No CDS". This field is non-null';


--
-- Name: COLUMN test_alert.genes; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.genes IS 'One or more genes this test alert uses for trigger conditions';


--
-- Name: COLUMN test_alert.phenotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.phenotype IS 'A JSON object of gene symbol keys to phenotype description';


--
-- Name: COLUMN test_alert.activityscore; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.activityscore IS 'A JSON object of gene symbol keys to gene activity score';


--
-- Name: COLUMN test_alert.allelestatus; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.allelestatus IS 'Whether or not an allele is present, used mainly for HLA genes. This is a JSON mapping of gene to allele status (positive/negative)';


--
-- Name: COLUMN test_alert.lookupkey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.lookupkey IS 'A key to use for finding a specific test alert. Made of a JSON object of gene symbol to key value. The key value can be one of phenotype, activity score, or allele status depending on the gene.';


--
-- Name: COLUMN test_alert.drugid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.drugid IS 'The ID of a drug this alert text is for';


--
-- Name: COLUMN test_alert.alerttext; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.test_alert.alerttext IS 'An array of one or more pieces of alert text';


--
-- Name: test_alert_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.test_alert_view AS
 SELECT t.id AS testalertid,
    t.lookupkey,
    d.name AS drugname,
    t.population,
    t.alerttext,
    t.cdscontext
   FROM (cpic.test_alert t
     JOIN cpic.drug d ON (((t.drugid)::text = (d.drugid)::text)));


--
-- Name: VIEW test_alert_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.test_alert_view IS 'A view to help find test alert data when querying by the lookupKey';


--
-- Name: test_alert_lookup(text); Type: FUNCTION; Schema: cpic; Owner: -
--

CREATE FUNCTION cpic.test_alert_lookup(lookup text) RETURNS SETOF cpic.test_alert_view
    LANGUAGE sql STABLE SECURITY DEFINER
    AS $$
select * from cpic.test_alert_view where lookupkey <@ (
    select jsonb_object_agg(key, value) as lookupkey
    from (select lookupkey from cpic.diplotype where diplotypekey <@ lookup::jsonb) x,
        json_each(x.lookupkey)
)
$$;


--
-- Name: FUNCTION test_alert_lookup(lookup text); Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON FUNCTION cpic.test_alert_lookup(lookup text) IS 'This function helps translate diplotypes into test alert data. This relies on the test_alert_view to gather and filter relevant information. The lookup parameter is a JSON object of gene symbol to JSON allele representation.';


--
-- Name: auth_email_exists(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auth_email_exists(p_email text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
            SELECT EXISTS (
                SELECT 1 FROM public.users u WHERE LOWER(u.email) = LOWER(BTRIM(p_email))
            );
        $$;


--
-- Name: auth_lookup_refresh_token(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auth_lookup_refresh_token(p_token_hash text) RETURNS TABLE(id uuid, user_id bigint, organization_id text, token_family uuid, expires_at timestamp with time zone, revoked_at timestamp with time zone, replaced_by_id uuid, role text, is_active boolean, token_version integer)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
            SELECT
                rt.id,
                rt.user_id,
                u.organization_id,
                rt.token_family,
                rt.expires_at,
                rt.revoked_at,
                rt.replaced_by_id,
                u.role::TEXT,
                u.is_active,
                u.token_version
            FROM public.user_refresh_tokens rt
            JOIN public.users u ON u.id = rt.user_id
            WHERE rt.token_hash = BTRIM(p_token_hash)
            LIMIT 1;
        $$;


--
-- Name: auth_lookup_user_by_email(text); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.auth_lookup_user_by_email(p_email text) RETURNS TABLE(id bigint, organization_id text, password_hash text, role text, is_active boolean, token_version integer, mfa_enabled boolean, mfa_secret text, mfa_recovery_codes_hash jsonb, failed_login_count integer, locked_until timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public'
    AS $$
            SELECT
                u.id,
                u.organization_id,
                u.password_hash,
                u.role::TEXT,
                u.is_active,
                u.token_version,
                u.mfa_enabled,
                u.mfa_secret,
                u.mfa_recovery_codes_hash,
                u.failed_login_count,
                u.locked_until
            FROM public.users u
            WHERE LOWER(u.email) = LOWER(BTRIM(p_email))
            LIMIT 1;
        $$;


--
-- Name: block_active_release_gene_membership_change(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.block_active_release_gene_membership_change() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            IF TG_OP IN ('UPDATE', 'DELETE') AND EXISTS (
                SELECT 1 FROM knowledge_releases
                WHERE id = OLD.release_id AND is_active = TRUE
            ) THEN
                RAISE EXCEPTION 'active knowledge release gene membership is immutable';
            END IF;
            IF TG_OP IN ('INSERT', 'UPDATE') AND EXISTS (
                SELECT 1 FROM knowledge_releases
                WHERE id = NEW.release_id AND is_active = TRUE
            ) THEN
                RAISE EXCEPTION 'cannot add or change gene membership in an active knowledge release';
            END IF;
            IF TG_OP = 'DELETE' THEN
                RETURN OLD;
            END IF;
            RETURN NEW;
        END;
        $$;


--
-- Name: block_append_only_mutation(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.block_append_only_mutation() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            RAISE EXCEPTION 'Table % is append-only; % is prohibited', TG_TABLE_NAME, TG_OP;
        END;
        $$;


--
-- Name: enforce_cds_evaluation_immutability(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_cds_evaluation_immutability() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                RAISE EXCEPTION 'clinical_cds_evaluations row % cannot be deleted', OLD.id;
            END IF;
            IF NEW.patient_id IS DISTINCT FROM OLD.patient_id
               OR NEW.organization_id IS DISTINCT FROM OLD.organization_id
               OR NEW.specialty_id IS DISTINCT FROM OLD.specialty_id
               OR NEW.primary_reason IS DISTINCT FROM OLD.primary_reason
               OR NEW.current_drug_status IS DISTINCT FROM OLD.current_drug_status
               OR NEW.current_drug_action IS DISTINCT FROM OLD.current_drug_action
               OR NEW.current_drug_rationale IS DISTINCT FROM OLD.current_drug_rationale
               OR NEW.contributing_factors IS DISTINCT FROM OLD.contributing_factors
               OR NEW.ranked_alternatives IS DISTINCT FROM OLD.ranked_alternatives
               OR NEW.release_id IS DISTINCT FROM OLD.release_id
               OR NEW.engine_version IS DISTINCT FROM OLD.engine_version
               OR NEW.input_snapshot IS DISTINCT FROM OLD.input_snapshot
               OR NEW.matched_rule_ids IS DISTINCT FROM OLD.matched_rule_ids
               OR NEW.computed_at IS DISTINCT FROM OLD.computed_at THEN
                RAISE EXCEPTION 'clinical_cds_evaluations evidence fields are immutable for row %', OLD.id;
            END IF;
            RETURN NEW;
        END;
        $$;


--
-- Name: enforce_clinical_reports_integrity(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_clinical_reports_integrity() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            IF TG_OP = 'DELETE' THEN
                IF OLD.status = 'Final' THEN
                    RAISE EXCEPTION 'Final clinical report % cannot be deleted', OLD.id;
                END IF;
                RETURN OLD;
            END IF;

            IF OLD.status = 'Final' THEN
                IF NEW.status = 'Final' THEN
                    IF NEW.title IS DISTINCT FROM OLD.title
                       OR NEW.report_type IS DISTINCT FROM OLD.report_type
                       OR NEW.payload IS DISTINCT FROM OLD.payload
                       OR NEW.report_payload_encrypted IS DISTINCT FROM OLD.report_payload_encrypted
                       OR NEW.source_input_encrypted IS DISTINCT FROM OLD.source_input_encrypted
                       OR NEW.source_file_sha256 IS DISTINCT FROM OLD.source_file_sha256
                       OR NEW.content_sha256 IS DISTINCT FROM OLD.content_sha256
                       OR NEW.verification_hash IS DISTINCT FROM OLD.verification_hash
                       OR NEW.patient_id IS DISTINCT FROM OLD.patient_id
                       OR NEW.patient_name IS DISTINCT FROM OLD.patient_name
                       OR NEW.patient_mrn IS DISTINCT FROM OLD.patient_mrn
                       OR NEW.signed_at IS DISTINCT FROM OLD.signed_at
                       OR NEW.signed_by_user_id IS DISTINCT FROM OLD.signed_by_user_id
                       OR NEW.signature_meaning IS DISTINCT FROM OLD.signature_meaning
                       OR NEW.auth_method IS DISTINCT FROM OLD.auth_method THEN
                        RAISE EXCEPTION 'Final clinical report % is immutable; revise cleanly before editing', OLD.id;
                    END IF;
                ELSE
                    IF NOT EXISTS (
                        SELECT 1 FROM clinical_report_versions v
                        WHERE v.report_id = OLD.id AND v.version = OLD.version
                    ) THEN
                        RAISE EXCEPTION 'Cannot transition Final report % without archiving version % in clinical_report_versions', OLD.id, OLD.version;
                    END IF;
                END IF;
            END IF;
            RETURN NEW;
        END;
        $$;


--
-- Name: increment_row_version(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.increment_row_version() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        BEGIN
            IF NEW.row_version IS DISTINCT FROM OLD.row_version AND NEW.row_version <> OLD.row_version + 1 THEN
                RAISE EXCEPTION 'Optimistic lock conflict on % (expected row_version %, got %)',
                    TG_TABLE_NAME, OLD.row_version, NEW.row_version;
            END IF;
            NEW.row_version := OLD.row_version + 1;
            RETURN NEW;
        END;
        $$;


--
-- Name: set_audit_entry_hash(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.set_audit_entry_hash() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        DECLARE
            prior_hash TEXT;
        BEGIN
            PERFORM pg_advisory_xact_lock(hashtext(COALESCE(NEW.organization_id, 'default')));
            NEW."timestamp" := COALESCE(NEW."timestamp", NOW());
            SELECT entry_hash INTO prior_hash
            FROM clinical_audit_logs
            WHERE organization_id = NEW.organization_id
            ORDER BY id DESC
            LIMIT 1;
            NEW.previous_hash := COALESCE(prior_hash, '');
            NEW.entry_hash := encode(digest(
                COALESCE(NEW.organization_id, '') || '|' ||
                COALESCE(NEW.patient_id, '') || '|' ||
                COALESCE(NEW.action, '') || '|' ||
                COALESCE(NEW.details, '') || '|' ||
                COALESCE(NEW.user_identity, '') || '|' ||
                COALESCE(NEW.ip_address, '') || '|' ||
                COALESCE(NEW.result, '') || '|' ||
                COALESCE(NEW.record_id, '') || '|' ||
                to_char(NEW."timestamp" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '|' ||
                NEW.previous_hash,
                'sha256'
            ), 'hex');
            RETURN NEW;
        END;
        $$;


--
-- Name: validate_users_allowed_modules(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.validate_users_allowed_modules() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
        DECLARE
            mod_arr JSONB;
            elem TEXT;
            allowed_keys TEXT[] := ARRAY[
                'dashboard', 'demographics', 'gene_to_drug', 'drug_to_gene', 'support',
                'census', 'clinical_cds', 'signoff', 'consult_note',
                'prescription', 'ddi', 'food_interactions', 'adr_checker', 'translational_research'
            ];
        BEGIN
            IF NEW.allowed_modules IS NULL OR BTRIM(NEW.allowed_modules) = '' THEN
                RAISE EXCEPTION 'allowed_modules cannot be empty';
            END IF;
            mod_arr := NEW.allowed_modules::jsonb;
            IF jsonb_typeof(mod_arr) <> 'array' THEN
                RAISE EXCEPTION 'allowed_modules must be a JSON array';
            END IF;
            FOR elem IN SELECT jsonb_array_elements_text(mod_arr)
            LOOP
                IF elem = 'all' THEN
                    IF COALESCE(NEW.role, 'user') <> 'admin' THEN
                        RAISE EXCEPTION 'Module sentinel all is restricted to admin users';
                    END IF;
                ELSIF NOT (elem = ANY(allowed_keys)) THEN
                    RAISE EXCEPTION 'Unknown platform module key: %', elem;
                END IF;
            END LOOP;
            RETURN NEW;
        END;
        $$;


--
-- Name: allele; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.allele (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    version integer DEFAULT 1,
    genesymbol character varying(50) NOT NULL,
    name text NOT NULL,
    functionalstatus text,
    clinicalfunctionalstatus text,
    clinicalfunctionalsubstrate text,
    activityvalue character varying(50),
    definitionid integer NOT NULL,
    citations text[],
    strength text,
    functioncomments text,
    findings text,
    frequency jsonb,
    inferredfrequency boolean DEFAULT false
);


--
-- Name: TABLE allele; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.allele IS 'An allele of a gene';


--
-- Name: COLUMN allele.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN allele.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.version IS 'The version number, iterates on modification';


--
-- Name: COLUMN allele.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.genesymbol IS 'The HGNC symbol of the gene the allele is for, required';


--
-- Name: COLUMN allele.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.name IS 'The name of this allele, required';


--
-- Name: COLUMN allele.functionalstatus; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.functionalstatus IS 'The functional phenotype of this allele';


--
-- Name: COLUMN allele.clinicalfunctionalstatus; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.clinicalfunctionalstatus IS 'The functional phenotype of this allele used for clinical systems';


--
-- Name: COLUMN allele.clinicalfunctionalsubstrate; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.clinicalfunctionalsubstrate IS 'Allele clinical function substrate specificity, optional';


--
-- Name: COLUMN allele.activityvalue; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.activityvalue IS 'Descriptor of activity score, optional';


--
-- Name: COLUMN allele.definitionid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.definitionid IS 'The reference to the definition for this allele';


--
-- Name: COLUMN allele.citations; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.citations IS 'An array of PubMed IDs use as citations for this functional assignment';


--
-- Name: COLUMN allele.strength; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.strength IS 'The strength of evidence';


--
-- Name: COLUMN allele.functioncomments; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.functioncomments IS 'Comments this functional assignment of this allele';


--
-- Name: COLUMN allele.inferredfrequency; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele.inferredfrequency IS 'Indicates (with "true") that the frequencies for this allele have been inferred by an algorithm that aggregates the frequencies for other alleles of this gene and is not based on direct data, defaults to false, should only be 1 per gene';


--
-- Name: allele_definition; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.allele_definition (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    version integer DEFAULT 1,
    genesymbol character varying(50) NOT NULL,
    name text NOT NULL,
    pharmvarid character varying(50),
    matchesreferencesequence boolean DEFAULT false,
    structuralvariation boolean DEFAULT false
);


--
-- Name: TABLE allele_definition; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.allele_definition IS 'The definition for an allele of a gene';


--
-- Name: COLUMN allele_definition.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN allele_definition.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.genesymbol IS 'The HGNC symbol of the gene the allele is for, required';


--
-- Name: COLUMN allele_definition.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.name IS 'The name of this allele, required';


--
-- Name: COLUMN allele_definition.pharmvarid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.pharmvarid IS 'The PharmVar core allele ID for this allele';


--
-- Name: COLUMN allele_definition.matchesreferencesequence; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.matchesreferencesequence IS 'Indicates (with "true") the variants that define the named allele will match the reference sequence for the gene, defaults to false, should only be 1 per gene';


--
-- Name: COLUMN allele_definition.structuralvariation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_definition.structuralvariation IS 'Indicates whether this allele definition is a structural variant, default is false. If true, look in the pharmvarid field for the PharmVar ID that defines the structural variation.';


--
-- Name: allele_frequency; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.allele_frequency (
    alleleid integer NOT NULL,
    population integer NOT NULL,
    frequency numeric,
    label text,
    version integer DEFAULT 1,
    subjectsobserved integer
);


--
-- Name: TABLE allele_frequency; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.allele_frequency IS 'A frequency observation for a particular allele in a particular population';


--
-- Name: COLUMN allele_frequency.alleleid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.alleleid IS 'The ID of the allele for this observation';


--
-- Name: COLUMN allele_frequency.population; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.population IS 'The ID of the population for this observation';


--
-- Name: COLUMN allele_frequency.frequency; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.frequency IS 'The numeric representation of this frequency';


--
-- Name: COLUMN allele_frequency.label; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.label IS 'The textual label for this frequency, "-" means no observation made';


--
-- Name: COLUMN allele_frequency.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.version IS 'The version number, iterates on modification';


--
-- Name: COLUMN allele_frequency.subjectsobserved; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_frequency.subjectsobserved IS 'The number of alleles this allele was observed on in the population, i.e. the numerator of the frequency';


--
-- Name: pair; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.pair (
    pairid integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    genesymbol character varying(20),
    drugid character varying(20),
    guidelineid integer,
    usedforrecommendation boolean DEFAULT false,
    version integer DEFAULT 1,
    cpiclevel text NOT NULL,
    clinpgxlevel character varying(5),
    pgxtesting text,
    citations text[],
    removed boolean DEFAULT false,
    removeddate date,
    removedreason text,
    CONSTRAINT valid_cpiclevel_check CHECK ((cpiclevel = ANY (ARRAY[('A'::character varying)::text, ('A/B'::character varying)::text, ('B'::character varying)::text, ('B/C'::character varying)::text, ('C'::character varying)::text, ('C/D'::character varying)::text, ('D'::character varying)::text, ('Retired'::character varying)::text]))),
    CONSTRAINT valid_pgkblevel_check CHECK (((clinpgxlevel)::text = ANY (ARRAY[('1A'::character varying)::text, ('1B'::character varying)::text, ('2A'::character varying)::text, ('2B'::character varying)::text, ('3'::character varying)::text, ('4'::character varying)::text]))),
    CONSTRAINT valid_pmids CHECK ((array_to_string(citations, ''::text) ~ '\d+'::text)),
    CONSTRAINT valid_used_check CHECK (((NOT usedforrecommendation) OR (guidelineid IS NOT NULL)))
);


--
-- Name: TABLE pair; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.pair IS 'A pair of a gene and a drug that is notable to CPIC';


--
-- Name: COLUMN pair.pairid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.pairid IS 'A synthetic numerical id, automatically assigned, primary key';


--
-- Name: COLUMN pair.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.genesymbol IS 'The HGNC symbol of the gene in this pair, required';


--
-- Name: COLUMN pair.drugid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.drugid IS 'The ID of the drug in this pair, required';


--
-- Name: COLUMN pair.guidelineid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.guidelineid IS 'The ID of a guideline this pair is described in, optional';


--
-- Name: COLUMN pair.usedforrecommendation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.usedforrecommendation IS 'Whether the gene is used for recommendation lookup for the drug if this pair is part of a guideline, default false';


--
-- Name: COLUMN pair.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.version IS 'The version number, iterates on modification';


--
-- Name: COLUMN pair.cpiclevel; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.cpiclevel IS 'The CPIC level of this pair, required';


--
-- Name: COLUMN pair.clinpgxlevel; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.clinpgxlevel IS 'The top level of PharmGKB Clinical Annotation for this pair, optional';


--
-- Name: COLUMN pair.pgxtesting; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.pgxtesting IS 'The top level of PGx testing recommendation from PharmGKB label annotations, optional';


--
-- Name: COLUMN pair.citations; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.citations IS 'The PMID citations in an array for this pair, optional';


--
-- Name: COLUMN pair.removed; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.removed IS 'Has this pair been "removed", eg is no longer a valid pair, default false';


--
-- Name: COLUMN pair.removeddate; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.removeddate IS 'If removed, when was this pair "removed"';


--
-- Name: COLUMN pair.removedreason; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair.removedreason IS 'If removed, why was this pair "removed"';


--
-- Name: allele_guideline_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.allele_guideline_view AS
 SELECT DISTINCT a.genesymbol,
    a.name AS allele_name,
    g.name AS guideline_name,
    g.url AS guideline_url
   FROM ((cpic.allele a
     JOIN cpic.pair p ON (((a.genesymbol)::text = (p.genesymbol)::text)))
     JOIN cpic.guideline g ON ((g.id = p.guidelineid)))
  WHERE (a.clinicalfunctionalstatus IS NOT NULL);


--
-- Name: VIEW allele_guideline_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.allele_guideline_view IS 'A combination of alleles and the guidelines they appear in';


--
-- Name: COLUMN allele_guideline_view.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_guideline_view.genesymbol IS 'The HGNC symbol of the gene';


--
-- Name: COLUMN allele_guideline_view.allele_name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_guideline_view.allele_name IS 'The name of the allele';


--
-- Name: COLUMN allele_guideline_view.guideline_name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_guideline_view.guideline_name IS 'The name of the guideline this allele appears in';


--
-- Name: COLUMN allele_guideline_view.guideline_url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_guideline_view.guideline_url IS 'The URL to the guideline';


--
-- Name: allele_location_value; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.allele_location_value (
    alleledefinitionid integer NOT NULL,
    locationid integer NOT NULL,
    variantallele text NOT NULL,
    version integer DEFAULT 1
);


--
-- Name: TABLE allele_location_value; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.allele_location_value IS 'The change at a specific location for a specific allele';


--
-- Name: COLUMN allele_location_value.alleledefinitionid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_location_value.alleledefinitionid IS 'The reference to the allele this variant is on';


--
-- Name: COLUMN allele_location_value.locationid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_location_value.locationid IS 'The reference to the location this variant is for';


--
-- Name: COLUMN allele_location_value.variantallele; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_location_value.variantallele IS 'The allele of this location for the allele';


--
-- Name: COLUMN allele_location_value.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.allele_location_value.version IS 'The version number, iterates on modification';


--
-- Name: change_log; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.change_log (
    date date NOT NULL,
    type text NOT NULL,
    entityid text,
    note text NOT NULL,
    version integer DEFAULT 1,
    deployedrelease text,
    id bigint NOT NULL
);


--
-- Name: TABLE change_log; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.change_log IS 'A dated freeform text description of a change made to a type of information and optionally for a specific entity';


--
-- Name: COLUMN change_log.date; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.date IS 'The date the log note is applicable';


--
-- Name: COLUMN change_log.type; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.type IS 'The type of data this log message is about';


--
-- Name: COLUMN change_log.entityid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.entityid IS 'Optional, the specific entity this note is about. For example, could be a gene symbol or drug ID';


--
-- Name: COLUMN change_log.note; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.note IS 'The freeform text note about what the change was';


--
-- Name: COLUMN change_log.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.version IS 'The version number, iterates on modification';


--
-- Name: COLUMN change_log.deployedrelease; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log.deployedrelease IS 'The release this change was deployed with';


--
-- Name: change_log_id_seq; Type: SEQUENCE; Schema: cpic; Owner: -
--

ALTER TABLE cpic.change_log ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME cpic.change_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: change_log_release; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.change_log_release (
    type text NOT NULL,
    entityid text,
    date date NOT NULL,
    note text NOT NULL,
    deployedrelease text NOT NULL,
    id bigint NOT NULL
);


--
-- Name: TABLE change_log_release; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.change_log_release IS 'Ledger of which release each change_log entry was deployed in, matched to change_log by type, entityid, date, and note. Maintained by the release process, not the importers.';


--
-- Name: COLUMN change_log_release.type; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log_release.type IS 'The type of data changed, matches change_log.type';


--
-- Name: COLUMN change_log_release.entityid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log_release.entityid IS 'The ID of the entity changed, matches change_log.entityid, optional';


--
-- Name: COLUMN change_log_release.date; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log_release.date IS 'The date of the change, matches change_log.date';


--
-- Name: COLUMN change_log_release.note; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log_release.note IS 'The note describing the change, matches change_log.note';


--
-- Name: COLUMN change_log_release.deployedrelease; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.change_log_release.deployedrelease IS 'The release tag (e.g. v1.62.0) this change was deployed with';


--
-- Name: change_log_release_id_seq; Type: SEQUENCE; Schema: cpic; Owner: -
--

ALTER TABLE cpic.change_log_release ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME cpic.change_log_release_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: gene; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.gene (
    symbol character varying(20) NOT NULL,
    chr character varying(20),
    genesequenceid text,
    proteinsequenceid text,
    chromosequenceid text,
    mrnasequenceid text,
    hgncid text,
    ncbiid text,
    ensemblid text,
    clinpgxid text,
    frequencymethods text,
    lookupmethod text DEFAULT 'PHENOTYPE'::text,
    version integer DEFAULT 1,
    notesondiplotype text,
    url text,
    functionmethods text,
    notesonallelenaming text,
    includephenotypefrequencies boolean DEFAULT true NOT NULL,
    includediplotypefrequencies boolean DEFAULT true NOT NULL,
    CONSTRAINT gene_chr_check CHECK (((chr)::text ~ '^chr\S+$'::text)),
    CONSTRAINT gene_chromosequenceid_check CHECK ((chromosequenceid ~ '^(NC_\S+)?$'::text)),
    CONSTRAINT gene_ensemblid_check CHECK ((ensemblid ~ '^(ENSG\d+)?$'::text)),
    CONSTRAINT gene_genesequenceid_check CHECK ((genesequenceid ~ '^(NG_\S+)?$'::text)),
    CONSTRAINT gene_hgncid_check CHECK ((hgncid ~ '^(HGNC:\d+)?$'::text)),
    CONSTRAINT gene_mrnasequenceid_check CHECK ((mrnasequenceid ~ '^(NM_\S+)?$'::text)),
    CONSTRAINT gene_pharmgkbid_check CHECK ((clinpgxid ~ '^(PA\d+)?$'::text)),
    CONSTRAINT gene_proteinsequenceid_check CHECK ((proteinsequenceid ~ '^(NP_\S+)?$'::text))
);


--
-- Name: TABLE gene; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.gene IS 'Gene information with a primary key of the approved HGNC symbol for the gene. This means any gene used in the table must be approved by HGNC.';


--
-- Name: COLUMN gene.symbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.symbol IS 'Approved HGNC symbol, primary key.';


--
-- Name: COLUMN gene.chr; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.chr IS 'Chromosome symbol. In the form chr##, where ## is the number or X/Y.';


--
-- Name: COLUMN gene.genesequenceid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.genesequenceid IS 'The RefSeq ID for the sequence that represents this gene, starts with "NG_". No version suffix.';


--
-- Name: COLUMN gene.proteinsequenceid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.proteinsequenceid IS 'The RefSeq ID for the sequence that represents the protein product of this gene, starts with "NP_". No version suffix.';


--
-- Name: COLUMN gene.chromosequenceid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.chromosequenceid IS 'The RefSeq ID for the sequence that represents the chromosome this gene is on, starts with "NC_". No version suffix.';


--
-- Name: COLUMN gene.mrnasequenceid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.mrnasequenceid IS 'The RefSeq ID for the sequence that represents the translation of this gene, starts with "NM_". No version suffix.';


--
-- Name: COLUMN gene.hgncid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.hgncid IS 'The HGNC numerical ID number for this gene prefixed by "HGNC:"';


--
-- Name: COLUMN gene.ncbiid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.ncbiid IS 'The NCBI Gene (Entrez) ID number for this gene';


--
-- Name: COLUMN gene.ensemblid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.ensemblid IS 'The Ensembl ID for this gene';


--
-- Name: COLUMN gene.clinpgxid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.clinpgxid IS 'The ID for this gene in ClinPGx';


--
-- Name: COLUMN gene.frequencymethods; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.frequencymethods IS 'Text documentation of the methods and caveats for allele frequency data';


--
-- Name: COLUMN gene.lookupmethod; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.lookupmethod IS 'The way to lookup information about diplotypes of this gene, should use ACTIVITY_SCORE, PHENOTYPE, or ALLELE_STATUS';


--
-- Name: COLUMN gene.notesondiplotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.notesondiplotype IS 'Optional notes about the diplotypes of the gene';


--
-- Name: COLUMN gene.includephenotypefrequencies; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.includephenotypefrequencies IS 'if allele frequencies exist for this gene, whether to calculate and display phenotype-level frequencies. a true value does not imply existence frequency data';


--
-- Name: COLUMN gene.includediplotypefrequencies; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene.includediplotypefrequencies IS 'if allele frequencies exist for this gene, whether to calculate and display diplotype-level frequencies. a true value does not imply existence frequency data';


--
-- Name: change_log_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.change_log_view AS
 WITH x AS (
         SELECT gene.symbol AS entityid,
            gene.symbol AS entityname
           FROM cpic.gene
        UNION ALL
         SELECT drug.drugid AS entityid,
            drug.name AS entityname
           FROM cpic.drug
        )
 SELECT l.date,
    l.type,
    x.entityname,
    l.note,
    l.deployedrelease
   FROM (cpic.change_log l
     LEFT JOIN x ON ((l.entityid = (x.entityid)::text)));


--
-- Name: VIEW change_log_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.change_log_view IS 'This view of the change_log table add the entity name to make it more readable';


--
-- Name: gene_result; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.gene_result (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    genesymbol character varying(50) NOT NULL,
    result text NOT NULL,
    activityscore text,
    ehrpriority text,
    consultationtext text,
    version integer DEFAULT 1,
    frequency jsonb
);


--
-- Name: TABLE gene_result; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.gene_result IS 'Possible phenotype values for a gene. The gene + phenotype + activity score should be unique.';


--
-- Name: COLUMN gene_result.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN gene_result.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.genesymbol IS 'The HGNC symbol of the gene in this pair, required';


--
-- Name: COLUMN gene_result.result; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.result IS 'The result for a gene, can either be a phenotype or "allele status" depending on the lookup method for the gene (see lookupMethod in gene table), required';


--
-- Name: COLUMN gene_result.activityscore; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.activityscore IS 'Activity score, optional';


--
-- Name: COLUMN gene_result.ehrpriority; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.ehrpriority IS 'EHR Priority Result, optional';


--
-- Name: COLUMN gene_result.consultationtext; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.consultationtext IS 'Consultation (Interpretation) Text Provided with Test Result';


--
-- Name: COLUMN gene_result.frequency; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result.frequency IS 'JSON map of frequencies for this gene result with keys being biogeographical groups';


--
-- Name: gene_result_diplotype; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.gene_result_diplotype (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    functionphenotypeid integer NOT NULL,
    diplotype text NOT NULL,
    diplotypekey jsonb NOT NULL,
    frequency jsonb
);


--
-- Name: TABLE gene_result_diplotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.gene_result_diplotype IS 'Specific diplotypes that are associated with a gene result. This table is a child of gene_result_lookup and distantly of gene_result';


--
-- Name: COLUMN gene_result_diplotype.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_diplotype.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN gene_result_diplotype.functionphenotypeid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_diplotype.functionphenotypeid IS 'An ID referencing a gene_result_lookup record, required';


--
-- Name: COLUMN gene_result_diplotype.diplotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_diplotype.diplotype IS 'A diplotype for the gene in the form Allele1/Allele2, required';


--
-- Name: COLUMN gene_result_diplotype.diplotypekey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_diplotype.diplotypekey IS 'A normalized JSON version of the diplotype for use in lookups. Should be an object with the allele names as properties and the counts as the values. Required';


--
-- Name: gene_result_lookup; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.gene_result_lookup (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    phenotypeid integer NOT NULL,
    lookupkey jsonb NOT NULL,
    function1 text,
    function2 text,
    activityvalue1 text,
    activityvalue2 text,
    totalactivityscore text,
    description text
);


--
-- Name: TABLE gene_result_lookup; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.gene_result_lookup IS 'Gene descriptions that, when combined, link to a gene result. This table is a child of gene_result.';


--
-- Name: COLUMN gene_result_lookup.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN gene_result_lookup.phenotypeid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.phenotypeid IS 'An ID referencing the gene_result this is associated with, required';


--
-- Name: COLUMN gene_result_lookup.lookupkey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.lookupkey IS 'A normalized JSON format of the data used to lookup a diplotype. The keys of this field are either the functions, activity scores, or allele statuses depending on what the gene requires. Required.';


--
-- Name: COLUMN gene_result_lookup.function1; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.function1 IS 'The first allele function';


--
-- Name: COLUMN gene_result_lookup.function2; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.function2 IS 'The second allele function';


--
-- Name: COLUMN gene_result_lookup.activityvalue1; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.activityvalue1 IS 'The activity score for the first allele function';


--
-- Name: COLUMN gene_result_lookup.activityvalue2; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.activityvalue2 IS 'The activity score for the second allele function';


--
-- Name: COLUMN gene_result_lookup.totalactivityscore; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.totalactivityscore IS 'The sum activity score for the functions';


--
-- Name: COLUMN gene_result_lookup.description; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.gene_result_lookup.description IS 'A description of the diplotypes associated with this phenotype';


--
-- Name: diplotype; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.diplotype AS
 SELECT gp.genesymbol,
    d.diplotype,
    pf.function1,
    pf.function2,
    pf.activityvalue1,
    pf.activityvalue2,
    pf.totalactivityscore,
    pf.description,
    d.diplotypekey,
    gp.result AS generesult,
    gp.ehrpriority,
    gp.consultationtext,
    json_build_object(gp.genesymbol,
        CASE
            WHEN (g.lookupmethod = 'ACTIVITY_SCORE'::text) THEN pf.totalactivityscore
            ELSE gp.result
        END) AS lookupkey
   FROM (((cpic.gene_result_diplotype d
     JOIN cpic.gene_result_lookup pf ON ((d.functionphenotypeid = pf.id)))
     JOIN cpic.gene_result gp ON ((pf.phenotypeid = gp.id)))
     JOIN cpic.gene g ON (((gp.genesymbol)::text = (g.symbol)::text)));


--
-- Name: VIEW diplotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.diplotype IS 'A combination of gene_result and gene_result_diplotype that allows you to easily query by diplotype and see the phenotype-related data for it';


--
-- Name: COLUMN diplotype.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.genesymbol IS 'The HGNC symbol of the gene in this pair, required';


--
-- Name: COLUMN diplotype.diplotype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.diplotype IS 'A diplotype for the gene in the form Allele1/Allele2, required';


--
-- Name: COLUMN diplotype.function1; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.function1 IS 'A functional assignment of one of the alleles, optional';


--
-- Name: COLUMN diplotype.function2; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.function2 IS 'A functional assignment of one of the alleles, optional';


--
-- Name: COLUMN diplotype.activityvalue1; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.activityvalue1 IS 'An activity value assignment of one of the alleles, optional';


--
-- Name: COLUMN diplotype.activityvalue2; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.activityvalue2 IS 'An activity value assignment of one of the alleles, optional';


--
-- Name: COLUMN diplotype.totalactivityscore; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.totalactivityscore IS 'The total Activity Score number, optional';


--
-- Name: COLUMN diplotype.description; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.description IS 'The long-form description of the diplotype';


--
-- Name: COLUMN diplotype.diplotypekey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.diplotypekey IS 'A normalized version of the diplotype that can be used for DB lookups';


--
-- Name: COLUMN diplotype.generesult; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.generesult IS 'The result for a gene, can either be a phenotype or "allele status" depending on the lookup method for the gene (see lookupMethod in gene table), required';


--
-- Name: COLUMN diplotype.lookupkey; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.diplotype.lookupkey IS 'A normalized version of the gene phenotype that can be used for recommendation or test alert lookup';


--
-- Name: data_progress; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.data_progress AS
 SELECT 'Gene'::text AS object_class,
    'Allele Definition Data'::text AS data_type,
    allele_definition.genesymbol AS object_name,
    count(*) AS n
   FROM cpic.allele_definition
  GROUP BY allele_definition.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'Allele Functionality Data'::text AS data_type,
    a.genesymbol AS object_name,
    count(*) AS n
   FROM cpic.allele a
  WHERE (a.clinicalfunctionalstatus IS NOT NULL)
  GROUP BY a.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'Diplotype to Phenotype Data'::text AS data_type,
    diplotype.genesymbol AS object_name,
    count(*) AS n
   FROM cpic.diplotype
  GROUP BY diplotype.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'Frequency Data'::text AS data_type,
    a.genesymbol AS object_name,
    count(*) AS n
   FROM (cpic.allele_frequency f
     JOIN cpic.allele a ON ((f.alleleid = a.id)))
  GROUP BY a.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'Gene CDS Data'::text AS data_type,
    gene_result.genesymbol AS object_name,
    count(*) AS n
   FROM cpic.gene_result
  WHERE (gene_result.consultationtext IS NOT NULL)
  GROUP BY gene_result.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'Gene Phenotype Data'::text AS data_type,
    g.genesymbol AS object_name,
    count(*) AS n
   FROM (cpic.gene_result g
     JOIN cpic.gene_result_lookup pf ON ((g.id = pf.phenotypeid)))
  GROUP BY g.genesymbol
UNION ALL
 SELECT 'Gene'::text AS object_class,
    'PharmVar Allele IDs'::text AS data_type,
    a.genesymbol AS object_name,
    count(*) AS n
   FROM cpic.allele_definition a
  WHERE (a.pharmvarid IS NOT NULL)
  GROUP BY a.genesymbol
UNION ALL
 SELECT 'Drug'::text AS object_class,
    'Flowcharts'::text AS data_type,
    drug.name AS object_name,
    count(*) AS n
   FROM cpic.drug
  WHERE (drug.flowchart IS NOT NULL)
  GROUP BY drug.name
UNION ALL
 SELECT 'Drug'::text AS object_class,
    'Table 2 Recommendations'::text AS data_type,
    d.name AS object_name,
    count(DISTINCT r.id) AS n
   FROM (cpic.recommendation r
     JOIN cpic.drug d ON (((r.drugid)::text = (d.drugid)::text)))
  GROUP BY d.name
UNION ALL
 SELECT 'Drug'::text AS object_class,
    'Drug Test Alerts'::text AS data_type,
    d.name AS object_name,
    count(DISTINCT t.id) AS n
   FROM (cpic.test_alert t
     JOIN cpic.drug d ON (((t.drugid)::text = (d.drugid)::text)))
  GROUP BY d.name
UNION ALL
 SELECT 'Drug'::text AS object_class,
    'Guideline'::text AS data_type,
    d.name AS object_name,
    count(DISTINCT g.id) AS n
   FROM ((cpic.guideline g
     JOIN cpic.pair p ON ((g.id = p.guidelineid)))
     JOIN cpic.drug d ON (((p.drugid)::text = (d.drugid)::text)))
  GROUP BY d.name;


--
-- Name: file_artifact; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.file_artifact (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    entityids text[],
    type text NOT NULL,
    filename text NOT NULL,
    url text
);


--
-- Name: TABLE file_artifact; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.file_artifact IS 'File artifact information. Each entry is a different file artifact generated by the system';


--
-- Name: COLUMN file_artifact.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN file_artifact.entityids; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact.entityids IS 'The IDs of the entities the file is for, required';


--
-- Name: COLUMN file_artifact.type; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact.type IS 'The type of file';


--
-- Name: COLUMN file_artifact.filename; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact.filename IS 'The name of the file (no path)';


--
-- Name: COLUMN file_artifact.url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact.url IS 'The permanent URL of the current version of this file';


--
-- Name: file_artifact_history; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.file_artifact_history (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    fileid integer NOT NULL,
    source text NOT NULL,
    changedate timestamp without time zone DEFAULT CURRENT_TIMESTAMP NOT NULL,
    changemessage text
);


--
-- Name: TABLE file_artifact_history; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.file_artifact_history IS 'History information for a related file artifact';


--
-- Name: COLUMN file_artifact_history.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact_history.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN file_artifact_history.fileid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact_history.fileid IS 'The ID of the related File Artifact';


--
-- Name: COLUMN file_artifact_history.source; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact_history.source IS 'Where this history message originated from';


--
-- Name: COLUMN file_artifact_history.changedate; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact_history.changedate IS 'The date the change was applied';


--
-- Name: COLUMN file_artifact_history.changemessage; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_artifact_history.changemessage IS 'A message describing the change that occurred';


--
-- Name: file_note; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.file_note (
    type text NOT NULL,
    entityid text,
    note text NOT NULL,
    ordinal integer NOT NULL,
    version integer DEFAULT 1,
    id bigint NOT NULL
);


--
-- Name: TABLE file_note; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.file_note IS 'An ordered note that should appear with the type of information specified';


--
-- Name: COLUMN file_note.type; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_note.type IS 'The type of information this note is about';


--
-- Name: COLUMN file_note.entityid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_note.entityid IS 'Optional, the specific entity this note is about. For example, could be a gene symbol or drug ID';


--
-- Name: COLUMN file_note.note; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_note.note IS 'The freeform text note about the type/entity';


--
-- Name: COLUMN file_note.ordinal; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_note.ordinal IS 'The index number for ordering notes of a given type/entity';


--
-- Name: COLUMN file_note.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.file_note.version IS 'The version number, iterates on modification';


--
-- Name: file_note_id_seq; Type: SEQUENCE; Schema: cpic; Owner: -
--

ALTER TABLE cpic.file_note ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME cpic.file_note_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: file_status; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.file_status AS
 SELECT a.id,
    a.entityids,
    a.type,
    a.filename,
    a.url,
    history.latest_change
   FROM (cpic.file_artifact a
     LEFT JOIN ( SELECT h.fileid,
            max(h.changedate) AS latest_change
           FROM cpic.file_artifact_history h
          GROUP BY h.fileid) history ON ((a.id = history.fileid)))
  ORDER BY a.type, a.filename;


--
-- Name: flyway_schema_history; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.flyway_schema_history (
    installed_rank integer NOT NULL,
    version character varying(50),
    description character varying(200) NOT NULL,
    type character varying(20) NOT NULL,
    script character varying(1000) NOT NULL,
    checksum integer,
    installed_by character varying(100) NOT NULL,
    installed_on timestamp without time zone DEFAULT now() NOT NULL,
    execution_time integer NOT NULL,
    success boolean NOT NULL
);


--
-- Name: guideline_summary_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.guideline_summary_view AS
 SELECT g.name AS guideline_name,
    g.url AS guideline_url,
    array_agg(DISTINCT d.name) AS drugs,
    jsonb_agg(DISTINCT jsonb_build_object('symbol', p.genesymbol, 'url', (('https://cpicpgx.org/gene/'::text || lower((p.genesymbol)::text)) || '/'::text))) AS genes
   FROM ((cpic.guideline g
     JOIN cpic.pair p ON ((g.id = p.guidelineid)))
     JOIN cpic.drug d ON (((p.drugid)::text = (d.drugid)::text)))
  GROUP BY g.name, g.url;


--
-- Name: VIEW guideline_summary_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.guideline_summary_view IS 'This view lists guidelines and the genes and drugs that are associated with them';


--
-- Name: COLUMN guideline_summary_view.guideline_name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline_summary_view.guideline_name IS 'The title of the guideline';


--
-- Name: COLUMN guideline_summary_view.guideline_url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline_summary_view.guideline_url IS 'The URL of the guideline on the CPIC website';


--
-- Name: COLUMN guideline_summary_view.drugs; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline_summary_view.drugs IS 'An array of drug names associated with this guideline';


--
-- Name: COLUMN guideline_summary_view.genes; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.guideline_summary_view.genes IS 'An array of gene data associated with this guideline, each object will have a symbol and a URL for the gene on the CPIC website';


--
-- Name: pair_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.pair_view AS
 SELECT p.pairid,
    p.drugid,
    d.name AS drugname,
    p.genesymbol,
    g.name AS guidelinename,
    g.url AS guidelineurl,
    p.cpiclevel,
    p.clinpgxlevel,
    p.pgxtesting,
    p.citations AS pmids,
        CASE
            WHEN (p.usedforrecommendation AND (p.guidelineid IS NOT NULL)) THEN 'Yes'::text
            WHEN ((NOT p.usedforrecommendation) AND (p.guidelineid IS NOT NULL)) THEN 'No'::text
            ELSE 'n/a'::text
        END AS usedforrecommendation,
        CASE
            WHEN (p.guidelineid IS NULL) THEN true
            ELSE false
        END AS provisional
   FROM ((cpic.pair p
     JOIN cpic.drug d ON (((p.drugid)::text = (d.drugid)::text)))
     LEFT JOIN cpic.guideline g ON ((p.guidelineid = g.id)))
  WHERE (p.removed IS FALSE);


--
-- Name: VIEW pair_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.pair_view IS 'This pairs view combines information from the pair, drug, and guideline tables to make a more readable view of pair data. This also limits result to pairs which have NOT been removed.';


--
-- Name: COLUMN pair_view.pairid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.pairid IS 'The primary key ID of this pair';


--
-- Name: COLUMN pair_view.drugid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.drugid IS 'The ID of the drug in the pair';


--
-- Name: COLUMN pair_view.drugname; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.drugname IS 'The name of the drug in the pair';


--
-- Name: COLUMN pair_view.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.genesymbol IS 'The symbol of the drug in the pair';


--
-- Name: COLUMN pair_view.guidelinename; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.guidelinename IS 'The name for the guideline of this pair';


--
-- Name: COLUMN pair_view.guidelineurl; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.guidelineurl IS 'The URL for the guideline of this pair';


--
-- Name: COLUMN pair_view.cpiclevel; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.cpiclevel IS 'The CPIC-assigned level of the pair';


--
-- Name: COLUMN pair_view.clinpgxlevel; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.clinpgxlevel IS 'The top level of ClinPGx Summary Annotation of the pair';


--
-- Name: COLUMN pair_view.pgxtesting; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.pgxtesting IS 'The testing level of the label annotation from ClinPGx for this pair';


--
-- Name: COLUMN pair_view.pmids; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.pmids IS 'The PMIDs for guideline publications of this pair';


--
-- Name: COLUMN pair_view.provisional; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.pair_view.provisional IS 'The CPIC level assigned to this pair is provisional, true if this pair is not part of a guideline';


--
-- Name: population; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.population (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    publicationid integer,
    ethnicity text NOT NULL,
    population text,
    populationinfo text,
    subjecttype text,
    subjectcount integer DEFAULT 0,
    version integer DEFAULT 1
);


--
-- Name: TABLE population; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.population IS 'A population description of a group of subjects';


--
-- Name: COLUMN population.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.id IS 'A synthetic primary key ID';


--
-- Name: COLUMN population.publicationid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.publicationid IS 'A reference to a publication';


--
-- Name: COLUMN population.ethnicity; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.ethnicity IS 'The major ethnicity grouping of this population';


--
-- Name: COLUMN population.population; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.population IS 'The descriptive name of this population, optional';


--
-- Name: COLUMN population.populationinfo; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.populationinfo IS 'Further information about this population, optional';


--
-- Name: COLUMN population.subjecttype; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.subjecttype IS 'Information about the types of subjects in this population';


--
-- Name: COLUMN population.subjectcount; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.subjectcount IS 'The total number of subjects in this population';


--
-- Name: COLUMN population.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population.version IS 'The version number, iterates on modification';


--
-- Name: population_frequency_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.population_frequency_view AS
 WITH x AS (
         SELECT a.id AS alleleid,
            a.genesymbol,
            a.name,
            f.key AS population_group,
                CASE
                    WHEN (jsonb_typeof(f.value) = 'null'::text) THEN NULL::numeric
                    ELSE (f.value)::numeric
                END AS freq_weighted_avg
           FROM (cpic.allele a
             CROSS JOIN LATERAL jsonb_each(a.frequency) f(key, value))
        ), y AS (
         SELECT f.alleleid,
            p.ethnicity,
            max(f.frequency) AS freq_max,
            min(f.frequency) AS freq_min,
            avg(f.frequency) AS freq_avg,
            sum(p.subjectcount) AS subjectcount
           FROM (cpic.population p
             JOIN cpic.allele_frequency f ON ((p.id = f.population)))
          GROUP BY f.alleleid, p.ethnicity
        )
 SELECT x.genesymbol,
    x.name,
    x.population_group,
    y.subjectcount,
    x.freq_weighted_avg,
    y.freq_avg,
    y.freq_max,
    y.freq_min
   FROM (x
     JOIN y ON (((x.alleleid = y.alleleid) AND (x.population_group = y.ethnicity))));


--
-- Name: VIEW population_frequency_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.population_frequency_view IS 'A summary of frequency data by allele and major population group';


--
-- Name: COLUMN population_frequency_view.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.genesymbol IS 'The HGNC symbol of the gene';


--
-- Name: COLUMN population_frequency_view.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.name IS 'The allele name';


--
-- Name: COLUMN population_frequency_view.population_group; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.population_group IS 'The major grouping of population';


--
-- Name: COLUMN population_frequency_view.subjectcount; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.subjectcount IS 'The count of subjects assigned the population group for the given allele';


--
-- Name: COLUMN population_frequency_view.freq_weighted_avg; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.freq_weighted_avg IS 'The average frequency weighted by total subjects';


--
-- Name: COLUMN population_frequency_view.freq_avg; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.freq_avg IS 'The unweighted average frequency (use with caution)';


--
-- Name: COLUMN population_frequency_view.freq_max; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.freq_max IS 'The maximum frequency observed';


--
-- Name: COLUMN population_frequency_view.freq_min; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.population_frequency_view.freq_min IS 'The minimum frequency observed';


--
-- Name: publication; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.publication (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    guidelineid integer,
    title text,
    authors text[],
    journal text,
    month integer,
    page character varying(50),
    volume character varying(50),
    year integer,
    pmid text,
    pmcid text,
    doi text,
    url text,
    version integer DEFAULT 1,
    highlightedonsite boolean DEFAULT false,
    fulltextfile text
);


--
-- Name: TABLE publication; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.publication IS 'Documents published to an external resource';


--
-- Name: COLUMN publication.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN publication.guidelineid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.guidelineid IS 'The ID for the guideline this publication is about, optional';


--
-- Name: COLUMN publication.pmid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.pmid IS 'The PubMed identifier for this publication';


--
-- Name: COLUMN publication.pmcid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.pmcid IS 'The PubMed Central identifier for this publication';


--
-- Name: COLUMN publication.doi; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.doi IS 'The Document Object Identifier (DOI) for this publication';


--
-- Name: COLUMN publication.url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.url IS 'The URL for this publication';


--
-- Name: COLUMN publication.highlightedonsite; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.highlightedonsite IS 'true means this publication will show in the CPIC site Publications page, defaults to false';


--
-- Name: COLUMN publication.fulltextfile; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication.fulltextfile IS 'publicly-accessible URL to full text of publication';


--
-- Name: publication_supplement; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.publication_supplement (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    publicationid integer NOT NULL,
    description text,
    url text NOT NULL,
    version integer DEFAULT 1
);


--
-- Name: TABLE publication_supplement; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.publication_supplement IS 'A table to hold optional supplemental files for publications';


--
-- Name: COLUMN publication_supplement.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication_supplement.id IS 'A synthetic numerical ID, primary key';


--
-- Name: COLUMN publication_supplement.publicationid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication_supplement.publicationid IS 'A foreign-key reference to the publication this is a supplement for';


--
-- Name: COLUMN publication_supplement.description; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication_supplement.description IS 'An optional free text description of the supplemental file';


--
-- Name: COLUMN publication_supplement.url; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication_supplement.url IS 'The publicly-accessible URL to the supplemental file';


--
-- Name: COLUMN publication_supplement.version; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.publication_supplement.version IS 'The version number, iterates on modification';


--
-- Name: recommendation_alleles_view; Type: VIEW; Schema: cpic; Owner: -
--

CREATE VIEW cpic.recommendation_alleles_view AS
 SELECT a.genesymbol,
    g.chr,
    g.lookupmethod,
    array_agg(DISTINCT a.name ORDER BY a.name) AS alleles,
    count(DISTINCT a.name) AS allele_count
   FROM (cpic.allele a
     JOIN cpic.gene g ON (((a.genesymbol)::text = (g.symbol)::text)))
  WHERE ((a.clinicalfunctionalstatus IS NOT NULL) AND (g.lookupmethod <> 'ALLELE_STATUS'::text))
  GROUP BY a.genesymbol, g.chr, g.lookupmethod
UNION
 SELECT g.symbol AS genesymbol,
    g.chr,
    g.lookupmethod,
    array_agg(DISTINCT a.value ORDER BY a.value) AS alleles,
    count(DISTINCT a.value) AS allele_count
   FROM (cpic.recommendation r
     JOIN cpic.drug d ON (((r.drugid)::text = (d.drugid)::text))),
    (LATERAL jsonb_each_text(r.lookupkey) a(key, value)
     JOIN cpic.gene g ON ((a.key = (g.symbol)::text)))
  WHERE ((r.allelestatus IS NOT NULL) AND (g.lookupmethod = 'ALLELE_STATUS'::text) AND (upper(a.value) !~~ '%NO%RESULT%'::text))
  GROUP BY g.symbol, g.chr, g.lookupmethod;


--
-- Name: VIEW recommendation_alleles_view; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON VIEW cpic.recommendation_alleles_view IS 'A list of genes that are used for recommendation lookup and the alleles to use for those lookups';


--
-- Name: sequence_location; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.sequence_location (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    version integer DEFAULT 1,
    name text,
    chromosomelocation text,
    genelocation text,
    proteinlocation text,
    genesymbol character varying(50) NOT NULL,
    dbsnpid text,
    "position" integer,
    CONSTRAINT chromosomelocation_nn CHECK ((chromosomelocation IS NOT NULL)),
    CONSTRAINT position_nn CHECK (("position" IS NOT NULL))
);


--
-- Name: TABLE sequence_location; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.sequence_location IS 'A location on a sequence';


--
-- Name: COLUMN sequence_location.name; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.name IS 'The short name of this sequence location, arbitrary but often the gene location and nucleotide change';


--
-- Name: COLUMN sequence_location.chromosomelocation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.chromosomelocation IS 'The partial HGVS representation of the location on the chromosomal sequence';


--
-- Name: COLUMN sequence_location.genelocation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.genelocation IS 'The partial HGVS representation of the location on the gene sequence';


--
-- Name: COLUMN sequence_location.proteinlocation; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.proteinlocation IS 'The partial HGVS representation of the location on the protein sequence';


--
-- Name: COLUMN sequence_location.genesymbol; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.genesymbol IS 'The HGNC symbol fo the gene this squence location falls in';


--
-- Name: COLUMN sequence_location.dbsnpid; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location.dbsnpid IS 'The DBSNP identifier (rs#) for this location, optional';


--
-- Name: COLUMN sequence_location."position"; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.sequence_location."position" IS 'The position, or starting position, of this variation on the chromosomal/mitochondrial sequence';


--
-- Name: statistic; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.statistic (
    createdon timestamp without time zone NOT NULL,
    stattype text NOT NULL,
    statvalue numeric NOT NULL
);


--
-- Name: TABLE statistic; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.statistic IS 'A collection of numerical statistics with metadata about this database and other CPIC data';


--
-- Name: term; Type: TABLE; Schema: cpic; Owner: -
--

CREATE TABLE cpic.term (
    id integer DEFAULT nextval('cpic.cpic_id'::regclass) NOT NULL,
    category text NOT NULL,
    term text NOT NULL,
    functionaldef text,
    geneticdef text,
    loinc text,
    version integer DEFAULT 1
);


--
-- Name: TABLE term; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON TABLE cpic.term IS 'Standardized terms for clinical PGx test results';


--
-- Name: COLUMN term.id; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.id IS 'A synthetic numerical ID, auto-assigned, primary key';


--
-- Name: COLUMN term.category; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.category IS 'Category group this term falls into';


--
-- Name: COLUMN term.term; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.term IS 'The term name';


--
-- Name: COLUMN term.functionaldef; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.functionaldef IS 'The functional definition of the term';


--
-- Name: COLUMN term.geneticdef; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.geneticdef IS 'The genetic definition of the term';


--
-- Name: COLUMN term.loinc; Type: COMMENT; Schema: cpic; Owner: -
--

COMMENT ON COLUMN cpic.term.loinc IS 'The LOINC identifier for the term';


--
-- Name: ai_resolution_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ai_resolution_audit (
    id bigint NOT NULL,
    request_id text NOT NULL,
    organization_id text NOT NULL,
    user_id bigint,
    kind text NOT NULL,
    source text NOT NULL,
    input_hash text NOT NULL,
    item_count integer DEFAULT 0 NOT NULL,
    prompt_version text NOT NULL,
    model_id text NOT NULL,
    provider text NOT NULL,
    accepted_count integer DEFAULT 0 NOT NULL,
    edited_count integer DEFAULT 0 NOT NULL,
    rejected_count integer DEFAULT 0 NOT NULL,
    outcome text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_ai_res_audit_kind CHECK ((kind = ANY (ARRAY['medication_list'::text, 'lab_tests'::text, 'genotype_file'::text, 'ai_fallback'::text]))),
    CONSTRAINT ck_ai_res_audit_source CHECK ((source = ANY (ARRAY['typed'::text, 'ocr'::text, 'file_inspect'::text, 'evidence_pack'::text, 'free_recall'::text])))
);

ALTER TABLE ONLY public.ai_resolution_audit FORCE ROW LEVEL SECURITY;


--
-- Name: ai_resolution_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.ai_resolution_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: ai_resolution_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.ai_resolution_audit_id_seq OWNED BY public.ai_resolution_audit.id;


--
-- Name: alembic_version; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.alembic_version (
    version_num character varying(32) NOT NULL
);


--
-- Name: allele_variant_map; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.allele_variant_map (
    allele_id bigint NOT NULL,
    variant_id bigint NOT NULL,
    defining_allele text NOT NULL,
    is_core_defining boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    role text DEFAULT 'required'::text NOT NULL,
    defining_allele_forward text,
    CONSTRAINT ck_allele_variant_map_role CHECK ((role = ANY (ARRAY['required'::text, 'informational'::text, 'not_assayable'::text])))
);


--
-- Name: assay_panel_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assay_panel_variants (
    panel_id bigint NOT NULL,
    variant_id bigint NOT NULL,
    is_required boolean DEFAULT true NOT NULL
);


--
-- Name: assay_panels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.assay_panels (
    id bigint NOT NULL,
    panel_code text NOT NULL,
    panel_name text NOT NULL,
    genome_build text,
    covers_cnv boolean DEFAULT false NOT NULL,
    release_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: assay_panels_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.assay_panels_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: assay_panels_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.assay_panels_id_seq OWNED BY public.assay_panels.id;


--
-- Name: audit_chain_anchors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_chain_anchors (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    last_audit_id bigint NOT NULL,
    entry_hash text NOT NULL,
    anchor_signature text NOT NULL,
    storage_uri text,
    anchored_by_user_id bigint,
    anchored_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.audit_chain_anchors FORCE ROW LEVEL SECURITY;


--
-- Name: audit_chain_anchors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_chain_anchors_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_chain_anchors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_chain_anchors_id_seq OWNED BY public.audit_chain_anchors.id;


--
-- Name: canonical_drug_specialties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.canonical_drug_specialties (
    canonical_drug_id bigint NOT NULL,
    specialty_id text NOT NULL,
    release_id bigint NOT NULL,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_canonical_drug_specialties_source_nonempty CHECK ((length(btrim(source)) > 0))
);


--
-- Name: canonical_drugs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.canonical_drugs (
    id bigint NOT NULL,
    canonical_name text NOT NULL,
    rxnorm_cui text,
    atc_code text,
    drug_class text,
    is_combination boolean DEFAULT false NOT NULL,
    clinical_status text DEFAULT 'active'::text NOT NULL,
    release_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    brand_names text,
    indication text,
    CONSTRAINT ck_canonical_drugs_clinical_status CHECK ((clinical_status = ANY (ARRAY['active'::text, 'deprecated'::text, 'review_required'::text])))
);


--
-- Name: canonical_drugs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.canonical_drugs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: canonical_drugs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.canonical_drugs_id_seq OWNED BY public.canonical_drugs.id;


--
-- Name: cds_hooks_log; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cds_hooks_log (
    id bigint NOT NULL,
    hook_type text NOT NULL,
    patient_id text,
    request_payload jsonb,
    response_cards jsonb,
    processing_time_ms integer,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL
);

ALTER TABLE ONLY public.cds_hooks_log FORCE ROW LEVEL SECURITY;


--
-- Name: cds_hooks_log_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cds_hooks_log_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cds_hooks_log_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cds_hooks_log_id_seq OWNED BY public.cds_hooks_log.id;


--
-- Name: clinical_audit_logs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_audit_logs (
    id bigint NOT NULL,
    patient_id text,
    action text NOT NULL,
    details text,
    user_identity text,
    ip_address text,
    "timestamp" timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    result text DEFAULT 'success'::text NOT NULL,
    record_id text,
    previous_hash text,
    entry_hash text
);

ALTER TABLE ONLY public.clinical_audit_logs FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_audit_logs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_audit_logs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_audit_logs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_audit_logs_id_seq OWNED BY public.clinical_audit_logs.id;


--
-- Name: clinical_cds_decisions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_cds_decisions (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    evaluation_id bigint NOT NULL,
    patient_id text,
    decision text NOT NULL,
    notes text,
    signed_by_user_id bigint,
    signer_name text NOT NULL,
    signer_license_number text,
    auth_method text NOT NULL,
    signature_meaning text NOT NULL,
    signature_hash text NOT NULL,
    decided_at timestamp with time zone DEFAULT now() NOT NULL,
    report_id text,
    ai_item_key text,
    CONSTRAINT ck_clinical_cds_decisions_val CHECK ((decision = ANY (ARRAY['Approved'::text, 'Modified'::text, 'Deferred'::text, 'Returned'::text, 'Rejected'::text])))
);

ALTER TABLE ONLY public.clinical_cds_decisions FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_cds_decisions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_cds_decisions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_cds_decisions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_cds_decisions_id_seq OWNED BY public.clinical_cds_decisions.id;


--
-- Name: clinical_cds_evaluations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_cds_evaluations (
    id bigint NOT NULL,
    patient_id text,
    specialty_id text,
    primary_reason text NOT NULL,
    current_drug_status text,
    current_drug_action text,
    current_drug_rationale text,
    contributing_factors jsonb,
    ranked_alternatives jsonb,
    phenoconversion_alerts jsonb,
    activity_scores jsonb,
    evidence_level text,
    physician_decision text,
    physician_notes text,
    prescriber_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    release_id bigint,
    engine_version text,
    input_snapshot jsonb,
    matched_rule_ids jsonb,
    computed_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_clinical_cds_evaluations_decision CHECK (((physician_decision IS NULL) OR (physician_decision = ANY (ARRAY['Pending Review'::text, 'Approved'::text, 'Modified'::text, 'Deferred'::text, 'Returned'::text, 'Rejected'::text]))))
);

ALTER TABLE ONLY public.clinical_cds_evaluations FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_cds_evaluations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_cds_evaluations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_cds_evaluations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_cds_evaluations_id_seq OWNED BY public.clinical_cds_evaluations.id;


--
-- Name: clinical_consult_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_consult_reports (
    id bigint NOT NULL,
    patient_id text NOT NULL,
    title text NOT NULL,
    full_text text,
    consultant text,
    signed boolean,
    fhir_bundle jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL
);

ALTER TABLE ONLY public.clinical_consult_reports FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_consult_reports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_consult_reports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_consult_reports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_consult_reports_id_seq OWNED BY public.clinical_consult_reports.id;


--
-- Name: clinical_lab_config; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_lab_config (
    organization_id text NOT NULL,
    laboratory_name text,
    accreditation_line text,
    medical_director_name text,
    medical_director_credentials text,
    signature_label text,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.clinical_lab_config FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_lab_results; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_lab_results (
    id bigint NOT NULL,
    patient_id text NOT NULL,
    test_id text NOT NULL,
    test_name text NOT NULL,
    specialty_id text,
    flag text,
    baseline text,
    target text,
    hours_since_dose text,
    loinc text,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    canonical_test_id text,
    organization_id text NOT NULL,
    numeric_value double precision,
    ucum_unit text,
    observed_at date,
    row_version integer DEFAULT 1 NOT NULL,
    unit_status text DEFAULT 'known'::text,
    CONSTRAINT ck_clinical_lab_results_unit_status CHECK (((unit_status IS NULL) OR (unit_status = ANY (ARRAY['known'::text, 'unknown'::text, 'unrecognized'::text]))))
);

ALTER TABLE ONLY public.clinical_lab_results FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_lab_results_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_lab_results_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_lab_results_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_lab_results_id_seq OWNED BY public.clinical_lab_results.id;


--
-- Name: clinical_medication_list; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_medication_list (
    id bigint NOT NULL,
    patient_id text NOT NULL,
    drug_name text NOT NULL,
    dose text,
    frequency text,
    route text,
    indication text,
    prescriber text,
    start_date text,
    is_active boolean,
    is_otc boolean,
    is_supplement boolean,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    row_version integer DEFAULT 1 NOT NULL,
    is_prn boolean DEFAULT false NOT NULL
);

ALTER TABLE ONLY public.clinical_medication_list FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_medication_list_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_medication_list_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_medication_list_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_medication_list_id_seq OWNED BY public.clinical_medication_list.id;


--
-- Name: clinical_patients; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_patients (
    id text NOT NULL,
    mrn text NOT NULL,
    name text NOT NULL,
    gender text NOT NULL,
    phone text,
    email text,
    attending_physician text,
    specialty_id text,
    primary_diagnosis text,
    indication text,
    allergies text,
    emergency_contact text,
    clinical_notes text,
    urgency_tier text,
    status text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    consent_status text DEFAULT 'Not recorded'::text NOT NULL,
    consent_version text,
    consent_obtained_at timestamp with time zone,
    consent_obtained_by text,
    medication_reconciliation_status text DEFAULT 'not_recorded'::text NOT NULL,
    medication_reconciled_at timestamp with time zone,
    medication_reconciled_by text,
    phi_encrypted_blob bytea,
    encryption_key_id text,
    date_of_birth_date date,
    legal_hold boolean DEFAULT false NOT NULL,
    legal_hold_reason text,
    erasure_requested_at timestamp with time zone,
    anonymized_at timestamp with time zone,
    is_demo boolean DEFAULT false NOT NULL,
    row_version integer DEFAULT 1 NOT NULL,
    specimen_type text,
    ancestry text,
    hepatic_status text,
    smoking_status text,
    egfr_value double precision,
    sex_at_birth text,
    gender_identity text,
    date_of_birth_partial text,
    age_value double precision,
    age_unit text DEFAULT 'years'::text,
    CONSTRAINT ck_clinical_patients_age_unit CHECK (((age_unit IS NULL) OR (age_unit = ANY (ARRAY['days'::text, 'weeks'::text, 'months'::text, 'years'::text])))),
    CONSTRAINT ck_clinical_patients_consent_status CHECK ((consent_status = ANY (ARRAY['Not recorded'::text, 'Pending'::text, 'Granted'::text, 'Revoked'::text, 'Withdrawn'::text]))),
    CONSTRAINT ck_clinical_patients_gender CHECK ((gender = ANY (ARRAY['Male'::text, 'Female'::text, 'Other'::text, 'Unknown'::text]))),
    CONSTRAINT ck_clinical_patients_status CHECK ((status = ANY (ARRAY['Active'::text, 'In progress'::text, 'Awaiting consent'::text, 'Awaiting results'::text, 'Ready for review'::text, 'Signed off'::text, 'Cancelled'::text]))),
    CONSTRAINT ck_clinical_patients_urgency CHECK (((urgency_tier IS NULL) OR (urgency_tier = ANY (ARRAY['Routine'::text, 'Expedited'::text, 'Urgent'::text, 'STAT'::text]))))
);

ALTER TABLE ONLY public.clinical_patients FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_protocol_selections; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_protocol_selections (
    id bigint NOT NULL,
    patient_id text NOT NULL,
    specialty_id text,
    selected_test_ids jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    row_version integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.clinical_protocol_selections FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_protocol_selections_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinical_protocol_selections_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinical_protocol_selections_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinical_protocol_selections_id_seq OWNED BY public.clinical_protocol_selections.id;


--
-- Name: clinical_report_shares; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_report_shares (
    id text NOT NULL,
    report_id text NOT NULL,
    recipient_email text,
    recipient_name text,
    expires_at timestamp with time zone NOT NULL,
    revoked boolean DEFAULT false NOT NULL,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    token_hash text,
    access_count integer DEFAULT 0 NOT NULL,
    last_accessed_at timestamp with time zone,
    CONSTRAINT ck_clinical_report_shares_expiry CHECK ((expires_at > created_at))
);

ALTER TABLE ONLY public.clinical_report_shares FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_report_versions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_report_versions (
    id text NOT NULL,
    report_id text NOT NULL,
    version text NOT NULL,
    status text NOT NULL,
    payload jsonb NOT NULL,
    signoff_data jsonb,
    change_summary text,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    content_sha256 character varying(64)
);

ALTER TABLE ONLY public.clinical_report_versions FORCE ROW LEVEL SECURITY;


--
-- Name: clinical_reports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinical_reports (
    id text NOT NULL,
    report_type text NOT NULL,
    title text NOT NULL,
    organization_id text NOT NULL,
    patient_id text,
    patient_name text,
    patient_mrn text,
    status text DEFAULT 'Draft'::text NOT NULL,
    version text DEFAULT 'v1.0'::text NOT NULL,
    reporting_clinician text,
    reporting_clinician_reg text,
    reviewing_clinician text,
    reviewing_clinician_reg text,
    verification_hash text,
    is_demo boolean DEFAULT false NOT NULL,
    payload jsonb DEFAULT '{}'::jsonb NOT NULL,
    signoff_data jsonb,
    created_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    release_id bigint,
    source_file_name text,
    source_file_sha256 character varying(64),
    source_input_encrypted bytea,
    report_payload_encrypted bytea,
    source_encryption_algorithm text,
    content_sha256 character varying(64),
    signed_at timestamp with time zone,
    signed_by_user_id bigint,
    signature_meaning text,
    auth_method text,
    encryption_key_id text DEFAULT 'k1'::text NOT NULL,
    legal_hold boolean DEFAULT false NOT NULL,
    legal_hold_reason text,
    retention_until timestamp with time zone,
    row_version integer DEFAULT 1 NOT NULL,
    rule_mode text DEFAULT 'approved_only'::text NOT NULL,
    ai_fallback_consent boolean DEFAULT false NOT NULL,
    rule_set_version text,
    CONSTRAINT ck_clinical_reports_rule_mode CHECK ((rule_mode = ANY (ARRAY['approved_only'::text, 'provisional'::text]))),
    CONSTRAINT ck_clinical_reports_status CHECK ((status = ANY (ARRAY['Draft'::text, 'Final'::text, 'Amended'::text, 'Revoked'::text, 'Superseded'::text]))),
    CONSTRAINT ck_clinical_reports_type CHECK ((report_type = ANY (ARRAY['pgx_analysis'::text, 'cds_consultation'::text, 'drug_to_gene'::text, 'consult_note'::text, 'clinical_cds'::text, 'medication_safety'::text])))
);

ALTER TABLE ONLY public.clinical_reports FORCE ROW LEVEL SECURITY;


--
-- Name: clinpgx_clinical_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_clinical_variants (
    id bigint NOT NULL,
    variant text,
    gene text,
    type text,
    level_of_evidence text,
    chemicals text,
    phenotypes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_clinical_variants_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_clinical_variants_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_clinical_variants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_clinical_variants_id_seq OWNED BY public.clinpgx_clinical_variants.id;


--
-- Name: clinpgx_drug_labels; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_drug_labels (
    pharmgkb_id text NOT NULL,
    name text,
    source text,
    biomarker_flag text,
    testing_level text,
    has_prescribing_info text,
    has_dosing_info text,
    has_alternate_drug text,
    has_other_prescribing_guidance text,
    cancer_genome text,
    prescribing text,
    chemicals text,
    genes text,
    variants_haplotypes text,
    latest_history_date text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_drug_labels_by_gene; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_drug_labels_by_gene (
    id bigint NOT NULL,
    gene_id text,
    gene_symbol text,
    label_ids text,
    label_names text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_drug_labels_by_gene_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_drug_labels_by_gene_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_drug_labels_by_gene_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_drug_labels_by_gene_id_seq OWNED BY public.clinpgx_drug_labels_by_gene.id;


--
-- Name: clinpgx_genes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_genes (
    pharmgkb_id text NOT NULL,
    ncbi_gene_id text,
    hgnc_id text,
    ensembl_id text,
    name text,
    symbol text,
    alternate_names text,
    alternate_symbols text,
    is_vip text,
    has_variant_annotation text,
    cross_references text,
    has_cpic_dosing_guideline text,
    chromosome text,
    chrom_start_grch37 bigint,
    chrom_stop_grch37 bigint,
    chrom_start_grch38 bigint,
    chrom_stop_grch38 bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_guideline_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_guideline_annotations (
    guideline_id text NOT NULL,
    name text,
    source text,
    obj_cls text,
    version integer,
    dosing_information boolean,
    alternate_drug_available boolean,
    has_testing_info boolean,
    other_prescribing_guidance boolean,
    cancer_genome boolean,
    pediatric boolean,
    related_genes jsonb,
    related_chemicals jsonb,
    related_alleles jsonb,
    citations jsonb,
    raw_json jsonb NOT NULL,
    source_filename text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_occurrences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_occurrences (
    source_type text,
    source_id text,
    source_name text,
    object_type text,
    object_id text,
    object_name text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    id bigint NOT NULL
);


--
-- Name: clinpgx_occurrences_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

ALTER TABLE public.clinpgx_occurrences ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME public.clinpgx_occurrences_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: clinpgx_phenotypes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_phenotypes (
    pharmgkb_id text NOT NULL,
    name text,
    alternate_names text,
    cross_references text,
    external_vocabulary text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_relationships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_relationships (
    id bigint NOT NULL,
    entity1_id text,
    entity1_name text,
    entity1_type text,
    entity2_id text,
    entity2_name text,
    entity2_type text,
    evidence text,
    association text,
    pk text,
    pd text,
    pmids text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_relationships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_relationships_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_relationships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_relationships_id_seq OWNED BY public.clinpgx_relationships.id;


--
-- Name: clinpgx_study_parameters; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_study_parameters (
    study_parameters_id text NOT NULL,
    variant_annotation_id text NOT NULL,
    study_type text,
    study_cases text,
    study_controls text,
    characteristics text,
    characteristics_type text,
    frequency_in_cases text,
    allele_of_frequency_in_cases text,
    frequency_in_controls text,
    allele_of_frequency_in_controls text,
    p_value text,
    ratio_stat_type text,
    ratio_stat text,
    confidence_interval_start text,
    confidence_interval_stop text,
    biogeographical_groups text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_summary_ann_alleles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_summary_ann_alleles (
    id bigint NOT NULL,
    summary_annotation_id text NOT NULL,
    genotype_allele text,
    annotation_text text,
    allele_function text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_summary_ann_alleles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_summary_ann_alleles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_summary_ann_alleles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_summary_ann_alleles_id_seq OWNED BY public.clinpgx_summary_ann_alleles.id;


--
-- Name: clinpgx_summary_ann_evidence; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_summary_ann_evidence (
    id bigint NOT NULL,
    summary_annotation_id text NOT NULL,
    evidence_id text,
    evidence_type text,
    evidence_url text,
    pmid text,
    summary text,
    score text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_summary_ann_evidence_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_summary_ann_evidence_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_summary_ann_evidence_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_summary_ann_evidence_id_seq OWNED BY public.clinpgx_summary_ann_evidence.id;


--
-- Name: clinpgx_summary_ann_history; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_summary_ann_history (
    id bigint NOT NULL,
    summary_annotation_id text NOT NULL,
    history_date text,
    type text,
    comment text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_summary_ann_history_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.clinpgx_summary_ann_history_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: clinpgx_summary_ann_history_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.clinpgx_summary_ann_history_id_seq OWNED BY public.clinpgx_summary_ann_history.id;


--
-- Name: clinpgx_summary_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_summary_annotations (
    summary_annotation_id text NOT NULL,
    variant_haplotypes text,
    gene text,
    level_of_evidence text,
    level_override text,
    level_modifiers text,
    score text,
    phenotype_category text,
    pmid_count integer,
    evidence_count integer,
    drugs text,
    phenotypes text,
    latest_history_date text,
    url text,
    specialty_population text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_var_drug_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_var_drug_annotations (
    variant_annotation_id text NOT NULL,
    variant_haplotypes text,
    gene text,
    drugs text,
    pmid text,
    phenotype_category text,
    significance text,
    notes text,
    sentence text,
    alleles text,
    specialty_population text,
    metabolizer_types text,
    is_plural text,
    is_associated text,
    direction_of_effect text,
    pd_pk_terms text,
    multiple_drugs_and_or text,
    population_types text,
    population_phenotypes_or_diseases text,
    multiple_phenotypes_or_diseases_and_or text,
    comparison_alleles_or_genotypes text,
    comparison_metabolizer_types text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_var_fa_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_var_fa_annotations (
    variant_annotation_id text NOT NULL,
    variant_haplotypes text,
    gene text,
    drugs text,
    pmid text,
    phenotype_category text,
    significance text,
    notes text,
    sentence text,
    alleles text,
    specialty_population text,
    assay_type text,
    metabolizer_types text,
    is_plural text,
    is_associated text,
    direction_of_effect text,
    functional_terms text,
    gene_product text,
    when_treated_with text,
    multiple_drugs_and_or text,
    cell_type text,
    comparison_alleles_or_genotypes text,
    comparison_metabolizer_types text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_var_pheno_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_var_pheno_annotations (
    variant_annotation_id text NOT NULL,
    variant_haplotypes text,
    gene text,
    drugs text,
    pmid text,
    phenotype_category text,
    significance text,
    notes text,
    sentence text,
    alleles text,
    specialty_population text,
    metabolizer_types text,
    is_plural text,
    is_associated text,
    direction_of_effect text,
    side_effect_efficacy_other text,
    phenotype text,
    multiple_phenotypes_and_or text,
    when_treated_with text,
    multiple_drugs_and_or text,
    population_types text,
    population_phenotypes_or_diseases text,
    multiple_phenotypes_or_diseases_and_or text,
    comparison_alleles_or_genotypes text,
    comparison_metabolizer_types text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinpgx_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinpgx_variants (
    variant_id text NOT NULL,
    variant_name text,
    gene_ids text,
    gene_symbols text,
    location text,
    variant_annotation_count integer,
    clinical_annotation_count integer,
    level12_clinical_annotation_count integer,
    guideline_annotation_count integer,
    label_annotation_count integer,
    synonyms text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinvar_allele_gene; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinvar_allele_gene (
    allele_id bigint NOT NULL,
    gene_id text NOT NULL,
    symbol text,
    gene_name text,
    genes_per_allele_id integer,
    category text,
    source text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: clinvar_variation_allele; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.clinvar_variation_allele (
    variation_id bigint NOT NULL,
    variation_type text,
    allele_id bigint NOT NULL,
    interpreted text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cpic_genes_drugs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cpic_genes_drugs (
    id bigint NOT NULL,
    drug text,
    gene text,
    guideline text,
    cpic_level text,
    clinpgx_level_of_evidence text,
    pgx_on_fda_label text,
    cpic_publications_pmid text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_retired boolean,
    gene_key text,
    drug_key text,
    cpic_level_clean text
);


--
-- Name: cpic_genes_drugs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cpic_genes_drugs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cpic_genes_drugs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cpic_genes_drugs_id_seq OWNED BY public.cpic_genes_drugs.id;


--
-- Name: cpic_guidelines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cpic_guidelines (
    id bigint NOT NULL,
    guideline text,
    drugs text,
    genes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cpic_guidelines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cpic_guidelines_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cpic_guidelines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cpic_guidelines_id_seq OWNED BY public.cpic_guidelines.id;


--
-- Name: cpic_provisional_genes_drugs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cpic_provisional_genes_drugs (
    id bigint NOT NULL,
    drug text,
    gene text,
    cpic_level text,
    clinpgx_level_of_evidence text,
    pgx_on_fda_label text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cpic_provisional_genes_drugs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cpic_provisional_genes_drugs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cpic_provisional_genes_drugs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cpic_provisional_genes_drugs_id_seq OWNED BY public.cpic_provisional_genes_drugs.id;


--
-- Name: data_source_licenses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.data_source_licenses (
    id bigint NOT NULL,
    source_key text NOT NULL,
    source_authority text NOT NULL,
    license_name text NOT NULL,
    license_url text,
    attribution_text text,
    commercial_use_allowed boolean,
    share_alike boolean,
    status text NOT NULL,
    quoted_from text NOT NULL,
    is_adaptation boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT data_source_licenses_status_check CHECK ((status = ANY (ARRAY['stated'::text, 'not_stated'::text])))
);


--
-- Name: data_source_licenses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.data_source_licenses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: data_source_licenses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.data_source_licenses_id_seq OWNED BY public.data_source_licenses.id;


--
-- Name: dataset_manifest; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.dataset_manifest (
    id bigint NOT NULL,
    dataset_name text NOT NULL,
    source_file text,
    source_format text,
    row_count integer,
    loaded_at timestamp with time zone DEFAULT now() NOT NULL,
    description text,
    raw_rows integer,
    deduped_rows integer,
    manifest_notes text
);


--
-- Name: dataset_manifest_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.dataset_manifest_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: dataset_manifest_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.dataset_manifest_id_seq OWNED BY public.dataset_manifest.id;


--
-- Name: drug_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.drug_aliases (
    id bigint NOT NULL,
    canonical_drug_id bigint NOT NULL,
    alias_text text NOT NULL,
    alias_type text DEFAULT 'generic'::text NOT NULL,
    is_ambiguous boolean DEFAULT false NOT NULL,
    source text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: drug_aliases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.drug_aliases_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: drug_aliases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.drug_aliases_id_seq OWNED BY public.drug_aliases.id;


--
-- Name: drug_components; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.drug_components (
    id bigint NOT NULL,
    parent_drug_id bigint NOT NULL,
    component_drug_id bigint NOT NULL,
    strength_text text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_drug_component_not_self CHECK ((parent_drug_id <> component_drug_id))
);


--
-- Name: drug_components_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.drug_components_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: drug_components_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.drug_components_id_seq OWNED BY public.drug_components.id;


--
-- Name: drug_gene_curation_audit; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.drug_gene_curation_audit (
    id bigint NOT NULL,
    drug_name text NOT NULL,
    legacy_gene text NOT NULL,
    source text NOT NULL,
    pharmacologist_decision text NOT NULL,
    reference text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: drug_gene_curation_audit_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.drug_gene_curation_audit_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: drug_gene_curation_audit_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.drug_gene_curation_audit_id_seq OWNED BY public.drug_gene_curation_audit.id;


--
-- Name: file_uploads; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.file_uploads (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    filename text NOT NULL,
    file_type text NOT NULL,
    detected_target text,
    detection_confidence numeric,
    status text DEFAULT 'pending'::text NOT NULL,
    total_rows integer,
    inserted_rows integer,
    skipped_rows integer,
    error_message text,
    column_mapping jsonb,
    preview_data jsonb,
    temp_file_path text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    committed_at timestamp with time zone,
    organization_id text NOT NULL,
    uploaded_by bigint,
    file_sha256 character varying(64),
    scan_status text DEFAULT 'clean'::text NOT NULL,
    CONSTRAINT ck_file_uploads_status CHECK ((status = ANY (ARRAY['pending'::text, 'previewed'::text, 'committed'::text, 'failed'::text, 'expired'::text])))
);

ALTER TABLE ONLY public.file_uploads FORCE ROW LEVEL SECURITY;


--
-- Name: gene_assay_limitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gene_assay_limitations (
    id bigint NOT NULL,
    gene_symbol text NOT NULL,
    unassessed_alleles text[] DEFAULT ARRAY[]::text[] NOT NULL,
    downgrade_normal boolean DEFAULT true NOT NULL,
    note text NOT NULL,
    source text NOT NULL,
    needs_pharmacologist_review boolean DEFAULT true NOT NULL,
    release_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: gene_assay_limitations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.gene_assay_limitations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: gene_assay_limitations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.gene_assay_limitations_id_seq OWNED BY public.gene_assay_limitations.id;


--
-- Name: gene_phenotype_map; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.gene_phenotype_map (
    id bigint NOT NULL,
    gene_symbol text NOT NULL,
    lookup_method text NOT NULL,
    min_score double precision,
    max_score double precision,
    function_pair text,
    genotype_key text,
    phenotype text NOT NULL,
    release_id bigint NOT NULL,
    source text NOT NULL,
    snapshot_version text NOT NULL,
    snapshot_retrieved_at timestamp with time zone NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_gpm_lookup_method CHECK ((lookup_method = ANY (ARRAY['activity_score'::text, 'function_pair'::text, 'genotype'::text])))
);


--
-- Name: gene_phenotype_map_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.gene_phenotype_map_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: gene_phenotype_map_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.gene_phenotype_map_id_seq OWNED BY public.gene_phenotype_map.id;


--
-- Name: genotype_quarantine_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.genotype_quarantine_calls (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    variant_id text NOT NULL,
    genotype text,
    quarantine_reason text NOT NULL,
    quarantined_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: genotype_quarantine_plus_minus; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.genotype_quarantine_plus_minus (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    marker_name text NOT NULL,
    alleles text,
    quarantine_reason text NOT NULL,
    quarantined_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: imgt_hla_alleles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.imgt_hla_alleles (
    allele_id text NOT NULL,
    allele text,
    gene_prefix text,
    gene_symbol text,
    allele_remainder text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: knowledge_release_genes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.knowledge_release_genes (
    release_id bigint NOT NULL,
    gene_symbol text NOT NULL,
    full_name text,
    chromosome text,
    function text,
    pharmacogene_class text,
    cpic_level text,
    mechanism text,
    high_impact_drug_consequence text,
    source text,
    source_version text,
    retrieved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    callable_from_snv boolean,
    cpic_level_source text
);


--
-- Name: knowledge_releases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.knowledge_releases (
    id bigint NOT NULL,
    release_code text NOT NULL,
    source_authority text NOT NULL,
    cpic_version text,
    dpwg_version text,
    pharmvar_version text,
    effective_date date,
    license_notes text,
    checksum text,
    clinical_validation_status text DEFAULT 'unvalidated_provisional'::text NOT NULL,
    is_active boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    prepared_by_user_id bigint,
    prepared_at timestamp with time zone,
    validated_by_user_id bigint,
    validated_at timestamp with time zone,
    approval_reference text,
    retired_at timestamp with time zone,
    retired_by_user_id bigint,
    normal_phenotype_policy text DEFAULT 'explicit'::text,
    CONSTRAINT ck_knowledge_releases_validation_status CHECK ((clinical_validation_status = ANY (ARRAY['unvalidated_provisional'::text, 'validated'::text])))
);


--
-- Name: knowledge_releases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.knowledge_releases_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: knowledge_releases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.knowledge_releases_id_seq OWNED BY public.knowledge_releases.id;


--
-- Name: master_allele_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_allele_aliases (
    id bigint NOT NULL,
    allele_id bigint NOT NULL,
    gene_symbol text NOT NULL,
    alias_name text NOT NULL,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: master_allele_aliases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_allele_aliases_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_allele_aliases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_allele_aliases_id_seq OWNED BY public.master_allele_aliases.id;


--
-- Name: master_alleles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_alleles (
    id bigint NOT NULL,
    gene_symbol text NOT NULL,
    allele_name text NOT NULL,
    rsid text,
    hgvs text,
    function_status text,
    activity_score double precision,
    frequency_global double precision,
    frequency_african double precision,
    frequency_asian double precision,
    frequency_european double precision,
    frequency_hispanic double precision,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_reference_wildtype boolean DEFAULT false NOT NULL,
    requires_cnv_or_structural_assay boolean DEFAULT false NOT NULL,
    release_id bigint NOT NULL,
    CONSTRAINT ck_master_alleles_function_status CHECK (((function_status IS NULL) OR (function_status = ANY (ARRAY['Normal'::text, 'Decreased'::text, 'No Function'::text, 'Increased'::text, 'Risk Positive'::text, 'Deficient'::text]))))
);


--
-- Name: master_alleles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_alleles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_alleles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_alleles_id_seq OWNED BY public.master_alleles.id;


--
-- Name: master_diagnostic_reference_ranges; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_diagnostic_reference_ranges (
    id bigint NOT NULL,
    test_id text NOT NULL,
    age_group text DEFAULT 'adult'::text NOT NULL,
    sex text DEFAULT 'all'::text NOT NULL,
    pregnancy_status text DEFAULT 'non_pregnant'::text NOT NULL,
    reference_low double precision,
    reference_high double precision,
    critical_low double precision,
    critical_high double precision,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: master_diagnostic_reference_ranges_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_diagnostic_reference_ranges_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_diagnostic_reference_ranges_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_diagnostic_reference_ranges_id_seq OWNED BY public.master_diagnostic_reference_ranges.id;


--
-- Name: master_diagnostic_test_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_diagnostic_test_aliases (
    alias_test_id text NOT NULL,
    canonical_test_id text,
    legacy_specialty_id text,
    mapping_status text DEFAULT 'proposed'::text NOT NULL,
    notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_test_aliases_mapping_status CHECK ((mapping_status = ANY (ARRAY['verified'::text, 'provisional'::text, 'unmapped'::text, 'deprecated'::text])))
);


--
-- Name: master_diagnostic_tests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_diagnostic_tests (
    id text NOT NULL,
    name text NOT NULL,
    specialty_id text,
    category text,
    unit text,
    loinc_code text,
    reference_low double precision,
    reference_high double precision,
    critical_low double precision,
    critical_high double precision,
    description text,
    sort_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    release_id bigint NOT NULL,
    population_scope text DEFAULT 'adult'::text NOT NULL
);


--
-- Name: master_drug_interactions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_drug_interactions (
    id bigint NOT NULL,
    drug_a text NOT NULL,
    drug_b text NOT NULL,
    severity text NOT NULL,
    mechanism text,
    clinical_effect text,
    recommendation text,
    evidence_level text,
    source text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    drug_a_canonical_id bigint,
    drug_b_canonical_id bigint,
    release_id bigint,
    CONSTRAINT ck_master_ddi_severity CHECK ((severity = ANY (ARRAY['Contraindicated'::text, 'Major'::text, 'Moderate'::text, 'Minor'::text])))
);


--
-- Name: master_drug_interactions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_drug_interactions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_drug_interactions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_drug_interactions_id_seq OWNED BY public.master_drug_interactions.id;


--
-- Name: master_genes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_genes (
    id bigint NOT NULL,
    symbol text NOT NULL,
    full_name text,
    chromosome text,
    function text,
    pharmacogene_class text,
    cpic_level text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    release_id bigint,
    mechanism text,
    high_impact_drug_consequence text,
    callable_from_snv boolean,
    cpic_level_source text,
    chrom text,
    cytoband text,
    symbol_is_gene boolean,
    cpic_level_clean text
);


--
-- Name: master_genes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_genes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_genes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_genes_id_seq OWNED BY public.master_genes.id;


--
-- Name: master_pgx_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_pgx_rules (
    id bigint NOT NULL,
    rule_class text,
    gene_symbol text NOT NULL,
    allele_or_phenotype text NOT NULL,
    drug_name text NOT NULL,
    drug_aliases text,
    severity text,
    action text NOT NULL,
    rationale text,
    cpic_level text,
    dpwg_level text,
    source text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    canonical_drug_id bigint NOT NULL,
    release_id bigint NOT NULL,
    recommendation_key text,
    normalized_phenotypes jsonb,
    condition_spec jsonb,
    source_authority text NOT NULL,
    source_version text,
    classification text,
    evidence_level text,
    fda_label_flag text DEFAULT 'none'::text NOT NULL,
    valid_from_partial boolean DEFAULT false NOT NULL,
    approval_status text DEFAULT 'draft'::text NOT NULL,
    approved_by text,
    approved_at timestamp with time zone,
    retrieved_at timestamp with time zone,
    source_passage text,
    needs_tier_review boolean DEFAULT false NOT NULL,
    cpic_recommendation_id bigint,
    cpic_guideline_id bigint,
    cpic_guideline_version integer,
    cpic_guideline_url text,
    population text,
    cpic_classification text,
    implications jsonb,
    comments text,
    tier_reviewed_by text,
    tier_reviewed_at timestamp with time zone,
    monitoring text,
    alternatives_json jsonb,
    patient_message_template text,
    dose_directive text,
    evidence_url text,
    review_status text DEFAULT 'pending'::text NOT NULL,
    review_notes text,
    reviewed_by text,
    reviewed_at timestamp with time zone,
    indication text,
    CONSTRAINT ck_master_pgx_rules_approval_status CHECK ((approval_status = ANY (ARRAY['draft'::text, 'approved'::text, 'superseded'::text]))),
    CONSTRAINT ck_master_pgx_rules_class CHECK ((rule_class = ANY (ARRAY['Class A'::text, 'Class B'::text, 'Class C'::text, 'Informative'::text]))),
    CONSTRAINT ck_master_pgx_rules_drug_release_pair CHECK (((canonical_drug_id IS NULL) = (release_id IS NULL))),
    CONSTRAINT ck_master_pgx_rules_fda_label_flag CHECK ((fda_label_flag = ANY (ARRAY['boxed_warning'::text, 'contraindication'::text, 'dose_cap'::text, 'informative'::text, 'none'::text]))),
    CONSTRAINT ck_master_pgx_rules_rec_key CHECK (((recommendation_key IS NULL) OR (recommendation_key = ANY (ARRAY['TOXICITY'::text, 'LACK OF EFFICACY'::text, 'INCREASE'::text, 'REDUCE'::text, 'STANDARD'::text, 'INFORMATIONAL'::text])))),
    CONSTRAINT ck_master_pgx_rules_review_status CHECK ((review_status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'changes_requested'::text, 'superseded'::text]))),
    CONSTRAINT ck_master_pgx_rules_severity CHECK ((severity = ANY (ARRAY['Critical'::text, 'Major'::text, 'Moderate'::text, 'Minor'::text, 'Minimal'::text])))
);


--
-- Name: master_pgx_rules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_pgx_rules_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_pgx_rules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_pgx_rules_id_seq OWNED BY public.master_pgx_rules.id;


--
-- Name: master_phenoconversion_rules; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_phenoconversion_rules (
    id bigint NOT NULL,
    perpetrator_drug text NOT NULL,
    target_enzyme text NOT NULL,
    effect text NOT NULL,
    phenotype_shift text,
    activity_score_adjustment double precision,
    clinical_note text,
    source text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    perpetrator_canonical_id bigint,
    release_id bigint
);


--
-- Name: master_phenoconversion_rules_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_phenoconversion_rules_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_phenoconversion_rules_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_phenoconversion_rules_id_seq OWNED BY public.master_phenoconversion_rules.id;


--
-- Name: master_specialties; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_specialties (
    id text NOT NULL,
    name text NOT NULL,
    description text,
    icon text,
    sort_order integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    canonical_specialty_id text,
    CONSTRAINT ck_master_specialties_not_self_canonical CHECK (((canonical_specialty_id IS NULL) OR (canonical_specialty_id <> id)))
);


--
-- Name: master_variants; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.master_variants (
    id bigint NOT NULL,
    gene_symbol text NOT NULL,
    rsid text,
    chrom text,
    pos_grch37 bigint,
    pos_grch38 bigint,
    ref_allele text,
    alt_allele text,
    variant_type text DEFAULT 'snv'::text NOT NULL,
    hgvs text,
    is_structural_or_cnv boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    release_id bigint NOT NULL,
    forward_ref_grch37 text,
    forward_ref_grch38 text,
    forward_alts_grch37 text[],
    forward_alts_grch38 text[],
    forward_strand_verified boolean,
    forward_source text,
    forward_retrieved_at timestamp with time zone,
    CONSTRAINT ck_master_variants_type CHECK ((variant_type = ANY (ARRAY['snv'::text, 'deletion'::text, 'insertion'::text, 'repeat'::text, 'cnv'::text, 'star_allele'::text])))
);


--
-- Name: master_variants_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.master_variants_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: master_variants_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.master_variants_id_seq OWNED BY public.master_variants.id;


--
-- Name: organizations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.organizations (
    id text NOT NULL,
    name text NOT NULL,
    organization_type text DEFAULT 'clinic'::text NOT NULL,
    default_locale text DEFAULT 'en'::text NOT NULL,
    default_timezone text DEFAULT 'UTC'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    settings jsonb DEFAULT '{}'::jsonb NOT NULL,
    ai_enabled boolean DEFAULT false NOT NULL,
    ai_dpa_reference text,
    ai_input_resolution_enabled boolean DEFAULT false NOT NULL,
    report_rule_mode text DEFAULT 'approved_only'::text NOT NULL,
    ai_fallback_enabled boolean DEFAULT false NOT NULL,
    is_demo boolean DEFAULT false NOT NULL,
    ai_free_recall_enabled boolean DEFAULT false NOT NULL,
    ai_max_items_per_report integer DEFAULT 25 NOT NULL,
    ai_daily_cap integer DEFAULT 100 NOT NULL,
    clinpgx_content_enabled boolean DEFAULT true NOT NULL,
    audit_updated_at timestamp with time zone,
    audit_updated_by text,
    CONSTRAINT ck_organizations_report_rule_mode CHECK ((report_rule_mode = ANY (ARRAY['approved_only'::text, 'provisional'::text])))
);


--
-- Name: patient_consents; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_consents (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    patient_id text NOT NULL,
    scope text NOT NULL,
    action text NOT NULL,
    consent_version text NOT NULL,
    actor_user_id bigint,
    actor_identity text NOT NULL,
    reason text,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_patient_consents_action CHECK ((action = ANY (ARRAY['granted'::text, 'revoked'::text]))),
    CONSTRAINT ck_patient_consents_scope CHECK ((scope = ANY (ARRAY['pgx_analysis'::text, 'cds_evaluation'::text, 'external_sharing'::text, 'ai_processing'::text, 'research'::text])))
);

ALTER TABLE ONLY public.patient_consents FORCE ROW LEVEL SECURITY;


--
-- Name: patient_consents_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patient_consents_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patient_consents_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patient_consents_id_seq OWNED BY public.patient_consents.id;


--
-- Name: patient_data_requests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_data_requests (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    patient_id text NOT NULL,
    request_type text NOT NULL,
    status text NOT NULL,
    requested_by_user_id bigint,
    reason text,
    result_summary jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT ck_patient_data_requests_status CHECK ((status = ANY (ARRAY['pending'::text, 'completed'::text, 'blocked_legal_hold'::text, 'rejected'::text]))),
    CONSTRAINT ck_patient_data_requests_type CHECK ((request_type = ANY (ARRAY['export'::text, 'erasure'::text])))
);

ALTER TABLE ONLY public.patient_data_requests FORCE ROW LEVEL SECURITY;


--
-- Name: patient_data_requests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patient_data_requests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patient_data_requests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patient_data_requests_id_seq OWNED BY public.patient_data_requests.id;


--
-- Name: patient_pgx_profiles; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_pgx_profiles (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    patient_id text NOT NULL,
    gene_symbol text,
    variant text,
    genotype text,
    phenotype text,
    clinical_implication text,
    sample_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    row_version integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.patient_pgx_profiles FORCE ROW LEVEL SECURITY;


--
-- Name: patient_pgx_profiles_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patient_pgx_profiles_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patient_pgx_profiles_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patient_pgx_profiles_id_seq OWNED BY public.patient_pgx_profiles.id;


--
-- Name: patient_registrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_registrations (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    registration_type character varying(20) DEFAULT 'patient'::character varying NOT NULL,
    name character varying(255) NOT NULL,
    dob character varying(50),
    age integer,
    gender character varying(50),
    height numeric,
    weight numeric,
    address text,
    blood_pressure character varying(100),
    lipid_profile character varying(100),
    sugar_levels character varying(100),
    temperature character varying(100),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    organization_id text NOT NULL,
    clinical_patient_id text,
    sex_at_birth text,
    gender_identity text,
    date_of_birth_partial text,
    age_value double precision,
    age_unit text DEFAULT 'years'::text,
    CONSTRAINT ck_patient_registrations_age_unit CHECK (((age_unit IS NULL) OR (age_unit = ANY (ARRAY['days'::text, 'weeks'::text, 'months'::text, 'years'::text]))))
);

ALTER TABLE ONLY public.patient_registrations FORCE ROW LEVEL SECURITY;


--
-- Name: patient_registrations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patient_registrations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patient_registrations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patient_registrations_id_seq OWNED BY public.patient_registrations.id;


--
-- Name: patient_vitals_measurements; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.patient_vitals_measurements (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    patient_id text NOT NULL,
    weight_kg double precision,
    height_cm double precision,
    bp_systolic integer,
    bp_diastolic integer,
    heart_rate integer,
    blood_type text,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    row_version integer DEFAULT 1 NOT NULL
);

ALTER TABLE ONLY public.patient_vitals_measurements FORCE ROW LEVEL SECURITY;


--
-- Name: patient_vitals_measurements_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.patient_vitals_measurements_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: patient_vitals_measurements_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.patient_vitals_measurements_id_seq OWNED BY public.patient_vitals_measurements.id;


--
-- Name: pgx_ai_fallback_cache; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pgx_ai_fallback_cache (
    id bigint NOT NULL,
    cache_key text NOT NULL,
    gene_symbol text NOT NULL,
    phenotype text NOT NULL,
    drug_name text NOT NULL,
    mode text NOT NULL,
    evidence_pack_hash text NOT NULL,
    prompt_version text NOT NULL,
    model_id text NOT NULL,
    request_id text NOT NULL,
    response_payload jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: pgx_ai_fallback_cache_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pgx_ai_fallback_cache_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pgx_ai_fallback_cache_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pgx_ai_fallback_cache_id_seq OWNED BY public.pgx_ai_fallback_cache.id;


--
-- Name: pgx_annotations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pgx_annotations (
    id bigint NOT NULL,
    chemical_name text NOT NULL,
    gene_symbols text,
    pmid text,
    variation_name text,
    annotation_text text,
    raw_data jsonb,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    row_hash text NOT NULL,
    release_id bigint NOT NULL
);


--
-- Name: pgx_annotations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pgx_annotations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pgx_annotations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pgx_annotations_id_seq OWNED BY public.pgx_annotations.id;


--
-- Name: pgx_drug_monographs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pgx_drug_monographs (
    id bigint NOT NULL,
    drug_id text,
    drug_name text NOT NULL,
    drug_class text,
    primary_target text,
    target_gene text,
    primary_cyp text,
    transporter text,
    pgx_gene text,
    variant text,
    rsid text,
    metabolizer_phenotype text,
    mechanism_of_action text,
    half_life text,
    bioavailability text,
    protein_value text,
    vd_l_percent text,
    clearance text,
    route text,
    renal_ex text,
    therapeutic_range text,
    common_adr text,
    dose_adjustment text,
    cpic_level text,
    pharmgkb_id text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    canonical_drug_id bigint,
    release_id bigint
);


--
-- Name: pgx_drug_monographs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pgx_drug_monographs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pgx_drug_monographs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pgx_drug_monographs_id_seq OWNED BY public.pgx_drug_monographs.id;


--
-- Name: pgx_file_mappings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.pgx_file_mappings (
    id bigint NOT NULL,
    request_id text NOT NULL,
    organization_id text NOT NULL,
    user_id bigint,
    file_hash text,
    file_format text,
    confirmed_mapping jsonb NOT NULL,
    provider text DEFAULT 'deterministic'::text NOT NULL,
    model_id text,
    confirmed_by_user_id bigint,
    confirmed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.pgx_file_mappings FORCE ROW LEVEL SECURITY;


--
-- Name: pgx_file_mappings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.pgx_file_mappings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: pgx_file_mappings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.pgx_file_mappings_id_seq OWNED BY public.pgx_file_mappings.id;


--
-- Name: phenotype_aliases; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.phenotype_aliases (
    id bigint NOT NULL,
    gene_symbol text NOT NULL,
    canonical_phenotype text NOT NULL,
    rule_phenotype text NOT NULL,
    needs_verification boolean DEFAULT true NOT NULL,
    release_id bigint NOT NULL,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: phenotype_aliases_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.phenotype_aliases_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: phenotype_aliases_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.phenotype_aliases_id_seq OWNED BY public.phenotype_aliases.id;


--
-- Name: product_link_review; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.product_link_review (
    id bigint NOT NULL,
    product_id bigint NOT NULL,
    candidate_canonical_drug_id bigint,
    match_method text NOT NULL,
    similarity_score double precision,
    candidate_names jsonb DEFAULT '[]'::jsonb,
    status text DEFAULT 'pending'::text NOT NULL,
    reviewed_by text,
    reviewed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_product_link_review_status CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);


--
-- Name: product_link_review_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.product_link_review_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: product_link_review_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.product_link_review_id_seq OWNED BY public.product_link_review.id;


--
-- Name: products; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.products (
    id bigint NOT NULL,
    product_type text NOT NULL,
    original_id text,
    name text NOT NULL,
    brand text,
    generic_name text,
    mrp text,
    mrp_value numeric,
    primary_use text,
    side_effects text,
    directions_for_use text,
    prescription_required text,
    image_url text,
    alpha_section text,
    category text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    row_hash text NOT NULL,
    canonical_drug_id bigint,
    CONSTRAINT ck_products_product_type CHECK ((product_type = ANY (ARRAY['DRUG'::text, 'OTC'::text])))
);


--
-- Name: products_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.products_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: products_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.products_id_seq OWNED BY public.products.id;


--
-- Name: reference_citations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.reference_citations (
    pmid text NOT NULL,
    authors jsonb DEFAULT '[]'::jsonb NOT NULL,
    title text NOT NULL,
    journal text,
    year integer,
    volume text,
    pages text,
    doi text,
    url text,
    source text DEFAULT 'clinpgx_guideline_annotations'::text NOT NULL,
    source_authority text NOT NULL,
    license_id bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: retired_rsid_mappings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.retired_rsid_mappings (
    retired_rsid text NOT NULL,
    canonical_rsid text NOT NULL,
    gene text,
    source text DEFAULT 'dbSNP/PharmGKB'::text NOT NULL,
    verified boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    variant_class text DEFAULT 'snv'::text NOT NULL,
    allele_equivalence_verified boolean DEFAULT false NOT NULL,
    CONSTRAINT ck_retired_rsid_variant_class CHECK ((variant_class = ANY (ARRAY['snv'::text, 'repeat'::text, 'indel'::text, 'cnv'::text, 'unknown'::text])))
);


--
-- Name: sample_genotype_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_genotype_calls (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    variant_id text NOT NULL,
    genotype text
);


--
-- Name: sample_genotype_calls_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sample_genotype_calls_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sample_genotype_calls_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sample_genotype_calls_id_seq OWNED BY public.sample_genotype_calls.id;


--
-- Name: sample_genotype_calls_typed; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_genotype_calls_typed (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    variant_id text NOT NULL,
    rsid text,
    genotype_encoding text NOT NULL,
    alt_dosage smallint,
    genotype_raw text
);


--
-- Name: sample_genotype_plus_minus; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_genotype_plus_minus (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    marker_name text NOT NULL,
    alleles text
);


--
-- Name: sample_genotype_plus_minus_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sample_genotype_plus_minus_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sample_genotype_plus_minus_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sample_genotype_plus_minus_id_seq OWNED BY public.sample_genotype_plus_minus.id;


--
-- Name: sample_genotype_plus_minus_typed; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_genotype_plus_minus_typed (
    id bigint NOT NULL,
    sample_id text NOT NULL,
    marker_name text NOT NULL,
    alleles_raw text,
    allele_class text NOT NULL,
    allele_1 text,
    allele_2 text
);


--
-- Name: sample_variant_calls; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls (
    sample_id bigint NOT NULL,
    raw_variant_id text NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
)
PARTITION BY HASH (sample_id);


--
-- Name: sample_variant_calls_p0; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p0 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p1; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p1 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p2; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p2 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p3; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p3 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p4; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p4 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p5; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p5 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p6; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p6 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: sample_variant_calls_p7; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sample_variant_calls_p7 (
    sample_id bigint CONSTRAINT sample_variant_calls_sample_id_not_null NOT NULL,
    raw_variant_id text CONSTRAINT sample_variant_calls_raw_variant_id_not_null NOT NULL,
    rsid_normalized text,
    master_variant_id bigint,
    chrom text,
    pos bigint,
    raw_genotype text,
    alt_allele_count smallint,
    alleles text,
    call_status text DEFAULT 'called'::text CONSTRAINT sample_variant_calls_call_status_not_null NOT NULL,
    created_at timestamp with time zone DEFAULT now() CONSTRAINT sample_variant_calls_created_at_not_null NOT NULL,
    CONSTRAINT ck_svc_alt_count CHECK (((alt_allele_count IS NULL) OR (alt_allele_count = ANY (ARRAY[0, 1, 2])))),
    CONSTRAINT ck_svc_call_status CHECK ((call_status = ANY (ARRAY['called'::text, 'no_call'::text, 'ambiguous'::text, 'unparseable'::text])))
);


--
-- Name: samples; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.samples (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    patient_id text,
    sample_code text NOT NULL,
    source_format text NOT NULL,
    genome_build text DEFAULT 'unspecified'::text NOT NULL,
    dosage_encoding text DEFAULT 'unknown'::text NOT NULL,
    dosage_counted_allele text DEFAULT 'alt'::text NOT NULL,
    strand_convention text DEFAULT 'unknown'::text NOT NULL,
    convention_verified boolean DEFAULT false NOT NULL,
    file_sha256 text,
    uploaded_by_user_id bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ck_samples_counted_allele CHECK ((dosage_counted_allele = ANY (ARRAY['alt'::text, 'ref'::text, 'effect'::text, 'unknown'::text]))),
    CONSTRAINT ck_samples_dosage_encoding CHECK ((dosage_encoding = ANY (ARRAY['numeric_dosage_012'::text, 'diploid_letters'::text, 'plus_minus_strand'::text, 'vcf_gt'::text, 'unknown'::text]))),
    CONSTRAINT ck_samples_genome_build CHECK ((genome_build = ANY (ARRAY['GRCh37'::text, 'GRCh38'::text])))
);

ALTER TABLE ONLY public.samples FORCE ROW LEVEL SECURITY;


--
-- Name: samples_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.samples_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: samples_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.samples_id_seq OWNED BY public.samples.id;


--
-- Name: support_tickets; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.support_tickets (
    id bigint NOT NULL,
    organization_id text NOT NULL,
    user_id bigint,
    user_email text,
    user_name text,
    subject text NOT NULL,
    category text NOT NULL,
    priority text DEFAULT 'Standard'::text NOT NULL,
    message text NOT NULL,
    status text DEFAULT 'Open'::text NOT NULL,
    admin_reply text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone
);

ALTER TABLE ONLY public.support_tickets FORCE ROW LEVEL SECURITY;


--
-- Name: support_tickets_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.support_tickets_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: support_tickets_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.support_tickets_id_seq OWNED BY public.support_tickets.id;


--
-- Name: user_refresh_tokens; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.user_refresh_tokens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id bigint NOT NULL,
    organization_id text NOT NULL,
    token_hash text NOT NULL,
    token_family uuid NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    replaced_by_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);

ALTER TABLE ONLY public.user_refresh_tokens FORCE ROW LEVEL SECURITY;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    user_type character varying(50) NOT NULL,
    email character varying(255) NOT NULL,
    password_hash text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    name character varying(255) DEFAULT ''::character varying NOT NULL,
    mobile character varying(50) DEFAULT ''::character varying,
    address text DEFAULT ''::text,
    role character varying(50) DEFAULT 'user'::character varying NOT NULL,
    allowed_modules text DEFAULT '["dashboard", "demographics", "gene_to_drug", "drug_to_gene", "support"]'::text NOT NULL,
    analysis_count integer DEFAULT 0 NOT NULL,
    analysis_limit integer DEFAULT 5 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    organization_id text NOT NULL,
    mfa_enabled boolean DEFAULT false NOT NULL,
    mfa_secret text,
    mfa_enrolled_at timestamp with time zone,
    last_login_at timestamp with time zone,
    clinical_center text DEFAULT ''::text NOT NULL,
    clinical_center_logo text DEFAULT ''::text NOT NULL,
    license_number text,
    license_verified boolean DEFAULT false NOT NULL,
    failed_login_count integer DEFAULT 0 NOT NULL,
    locked_until timestamp with time zone,
    token_version integer DEFAULT 1 NOT NULL,
    mfa_recovery_codes_hash jsonb,
    CONSTRAINT ck_users_password_hash_bcrypt CHECK ((password_hash ~~ '$2%'::text)),
    CONSTRAINT ck_users_role CHECK (((role)::text = ANY ((ARRAY['user'::character varying, 'admin'::character varying])::text[]))),
    CONSTRAINT ck_users_user_type CHECK (((user_type)::text = ANY ((ARRAY['clinician'::character varying, 'pharmacist'::character varying, 'researcher'::character varying, 'patient'::character varying, 'hospital'::character varying])::text[])))
);

ALTER TABLE ONLY public.users FORCE ROW LEVEL SECURITY;


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: v_clinical_patients_compat; Type: VIEW; Schema: public; Owner: -
--

CREATE VIEW public.v_clinical_patients_compat WITH (security_invoker='true') AS
 SELECT cp.id,
    cp.mrn,
    cp.name,
    cp.gender,
    cp.phone,
    cp.email,
    cp.attending_physician,
    cp.specialty_id,
    cp.primary_diagnosis,
    cp.indication,
    cp.allergies,
    cp.emergency_contact,
    cp.clinical_notes,
    cp.urgency_tier,
    cp.status,
    cp.created_at,
    cp.updated_at,
    cp.organization_id,
    cp.consent_status,
    cp.consent_version,
    cp.consent_obtained_at,
    cp.consent_obtained_by,
    cp.medication_reconciliation_status,
    cp.medication_reconciled_at,
    cp.medication_reconciled_by,
    cp.phi_encrypted_blob,
    cp.encryption_key_id,
    cp.date_of_birth_date,
    cp.legal_hold,
    cp.legal_hold_reason,
    cp.erasure_requested_at,
    cp.anonymized_at,
    cp.is_demo,
    (EXTRACT(year FROM age((CURRENT_DATE)::timestamp with time zone, (cp.date_of_birth_date)::timestamp with time zone)))::integer AS age,
    pv.weight_kg,
    pv.height_cm,
        CASE
            WHEN ((pv.weight_kg > (0)::double precision) AND (pv.height_cm > (0)::double precision)) THEN (round(((pv.weight_kg / ((pv.height_cm / (100.0)::double precision) ^ (2)::double precision)))::numeric, 1))::double precision
            ELSE NULL::double precision
        END AS bmi,
        CASE
            WHEN ((pv.weight_kg > (0)::double precision) AND (pv.height_cm > (0)::double precision)) THEN (round((sqrt(((pv.height_cm * pv.weight_kg) / (3600.0)::double precision)))::numeric, 2))::double precision
            ELSE NULL::double precision
        END AS bsa,
    pv.bp_systolic,
    pv.bp_diastolic,
    pv.heart_rate,
    pv.blood_type
   FROM (public.clinical_patients cp
     LEFT JOIN LATERAL ( SELECT patient_vitals_measurements.weight_kg,
            patient_vitals_measurements.height_cm,
            patient_vitals_measurements.bp_systolic,
            patient_vitals_measurements.bp_diastolic,
            patient_vitals_measurements.heart_rate,
            patient_vitals_measurements.blood_type
           FROM public.patient_vitals_measurements
          WHERE (patient_vitals_measurements.patient_id = cp.id)
          ORDER BY patient_vitals_measurements.recorded_at DESC
         LIMIT 1) pv ON (true));


--
-- Name: sample_variant_calls_p0; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p0 FOR VALUES WITH (modulus 8, remainder 0);


--
-- Name: sample_variant_calls_p1; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p1 FOR VALUES WITH (modulus 8, remainder 1);


--
-- Name: sample_variant_calls_p2; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p2 FOR VALUES WITH (modulus 8, remainder 2);


--
-- Name: sample_variant_calls_p3; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p3 FOR VALUES WITH (modulus 8, remainder 3);


--
-- Name: sample_variant_calls_p4; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p4 FOR VALUES WITH (modulus 8, remainder 4);


--
-- Name: sample_variant_calls_p5; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p5 FOR VALUES WITH (modulus 8, remainder 5);


--
-- Name: sample_variant_calls_p6; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p6 FOR VALUES WITH (modulus 8, remainder 6);


--
-- Name: sample_variant_calls_p7; Type: TABLE ATTACH; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls ATTACH PARTITION public.sample_variant_calls_p7 FOR VALUES WITH (modulus 8, remainder 7);


--
-- Name: ai_resolution_audit id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_resolution_audit ALTER COLUMN id SET DEFAULT nextval('public.ai_resolution_audit_id_seq'::regclass);


--
-- Name: assay_panels id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panels ALTER COLUMN id SET DEFAULT nextval('public.assay_panels_id_seq'::regclass);


--
-- Name: audit_chain_anchors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_chain_anchors ALTER COLUMN id SET DEFAULT nextval('public.audit_chain_anchors_id_seq'::regclass);


--
-- Name: canonical_drugs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drugs ALTER COLUMN id SET DEFAULT nextval('public.canonical_drugs_id_seq'::regclass);


--
-- Name: cds_hooks_log id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cds_hooks_log ALTER COLUMN id SET DEFAULT nextval('public.cds_hooks_log_id_seq'::regclass);


--
-- Name: clinical_audit_logs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_audit_logs ALTER COLUMN id SET DEFAULT nextval('public.clinical_audit_logs_id_seq'::regclass);


--
-- Name: clinical_cds_decisions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions ALTER COLUMN id SET DEFAULT nextval('public.clinical_cds_decisions_id_seq'::regclass);


--
-- Name: clinical_cds_evaluations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations ALTER COLUMN id SET DEFAULT nextval('public.clinical_cds_evaluations_id_seq'::regclass);


--
-- Name: clinical_consult_reports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_consult_reports ALTER COLUMN id SET DEFAULT nextval('public.clinical_consult_reports_id_seq'::regclass);


--
-- Name: clinical_lab_results id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results ALTER COLUMN id SET DEFAULT nextval('public.clinical_lab_results_id_seq'::regclass);


--
-- Name: clinical_medication_list id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_medication_list ALTER COLUMN id SET DEFAULT nextval('public.clinical_medication_list_id_seq'::regclass);


--
-- Name: clinical_protocol_selections id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections ALTER COLUMN id SET DEFAULT nextval('public.clinical_protocol_selections_id_seq'::regclass);


--
-- Name: clinpgx_clinical_variants id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_clinical_variants ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_clinical_variants_id_seq'::regclass);


--
-- Name: clinpgx_drug_labels_by_gene id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_drug_labels_by_gene ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_drug_labels_by_gene_id_seq'::regclass);


--
-- Name: clinpgx_relationships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_relationships ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_relationships_id_seq'::regclass);


--
-- Name: clinpgx_summary_ann_alleles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_alleles ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_summary_ann_alleles_id_seq'::regclass);


--
-- Name: clinpgx_summary_ann_evidence id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_evidence ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_summary_ann_evidence_id_seq'::regclass);


--
-- Name: clinpgx_summary_ann_history id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_history ALTER COLUMN id SET DEFAULT nextval('public.clinpgx_summary_ann_history_id_seq'::regclass);


--
-- Name: cpic_genes_drugs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_genes_drugs ALTER COLUMN id SET DEFAULT nextval('public.cpic_genes_drugs_id_seq'::regclass);


--
-- Name: cpic_guidelines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_guidelines ALTER COLUMN id SET DEFAULT nextval('public.cpic_guidelines_id_seq'::regclass);


--
-- Name: cpic_provisional_genes_drugs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_provisional_genes_drugs ALTER COLUMN id SET DEFAULT nextval('public.cpic_provisional_genes_drugs_id_seq'::regclass);


--
-- Name: data_source_licenses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_source_licenses ALTER COLUMN id SET DEFAULT nextval('public.data_source_licenses_id_seq'::regclass);


--
-- Name: dataset_manifest id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_manifest ALTER COLUMN id SET DEFAULT nextval('public.dataset_manifest_id_seq'::regclass);


--
-- Name: drug_aliases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_aliases ALTER COLUMN id SET DEFAULT nextval('public.drug_aliases_id_seq'::regclass);


--
-- Name: drug_components id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_components ALTER COLUMN id SET DEFAULT nextval('public.drug_components_id_seq'::regclass);


--
-- Name: drug_gene_curation_audit id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_gene_curation_audit ALTER COLUMN id SET DEFAULT nextval('public.drug_gene_curation_audit_id_seq'::regclass);


--
-- Name: gene_assay_limitations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_assay_limitations ALTER COLUMN id SET DEFAULT nextval('public.gene_assay_limitations_id_seq'::regclass);


--
-- Name: gene_phenotype_map id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_phenotype_map ALTER COLUMN id SET DEFAULT nextval('public.gene_phenotype_map_id_seq'::regclass);


--
-- Name: knowledge_releases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases ALTER COLUMN id SET DEFAULT nextval('public.knowledge_releases_id_seq'::regclass);


--
-- Name: master_allele_aliases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_allele_aliases ALTER COLUMN id SET DEFAULT nextval('public.master_allele_aliases_id_seq'::regclass);


--
-- Name: master_alleles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_alleles ALTER COLUMN id SET DEFAULT nextval('public.master_alleles_id_seq'::regclass);


--
-- Name: master_diagnostic_reference_ranges id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_reference_ranges ALTER COLUMN id SET DEFAULT nextval('public.master_diagnostic_reference_ranges_id_seq'::regclass);


--
-- Name: master_drug_interactions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_drug_interactions ALTER COLUMN id SET DEFAULT nextval('public.master_drug_interactions_id_seq'::regclass);


--
-- Name: master_genes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_genes ALTER COLUMN id SET DEFAULT nextval('public.master_genes_id_seq'::regclass);


--
-- Name: master_pgx_rules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_pgx_rules ALTER COLUMN id SET DEFAULT nextval('public.master_pgx_rules_id_seq'::regclass);


--
-- Name: master_phenoconversion_rules id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_phenoconversion_rules ALTER COLUMN id SET DEFAULT nextval('public.master_phenoconversion_rules_id_seq'::regclass);


--
-- Name: master_variants id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_variants ALTER COLUMN id SET DEFAULT nextval('public.master_variants_id_seq'::regclass);


--
-- Name: patient_consents id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_consents ALTER COLUMN id SET DEFAULT nextval('public.patient_consents_id_seq'::regclass);


--
-- Name: patient_data_requests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_data_requests ALTER COLUMN id SET DEFAULT nextval('public.patient_data_requests_id_seq'::regclass);


--
-- Name: patient_pgx_profiles id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles ALTER COLUMN id SET DEFAULT nextval('public.patient_pgx_profiles_id_seq'::regclass);


--
-- Name: patient_registrations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_registrations ALTER COLUMN id SET DEFAULT nextval('public.patient_registrations_id_seq'::regclass);


--
-- Name: patient_vitals_measurements id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_vitals_measurements ALTER COLUMN id SET DEFAULT nextval('public.patient_vitals_measurements_id_seq'::regclass);


--
-- Name: pgx_ai_fallback_cache id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_ai_fallback_cache ALTER COLUMN id SET DEFAULT nextval('public.pgx_ai_fallback_cache_id_seq'::regclass);


--
-- Name: pgx_annotations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_annotations ALTER COLUMN id SET DEFAULT nextval('public.pgx_annotations_id_seq'::regclass);


--
-- Name: pgx_drug_monographs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_drug_monographs ALTER COLUMN id SET DEFAULT nextval('public.pgx_drug_monographs_id_seq'::regclass);


--
-- Name: pgx_file_mappings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_file_mappings ALTER COLUMN id SET DEFAULT nextval('public.pgx_file_mappings_id_seq'::regclass);


--
-- Name: phenotype_aliases id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phenotype_aliases ALTER COLUMN id SET DEFAULT nextval('public.phenotype_aliases_id_seq'::regclass);


--
-- Name: product_link_review id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_link_review ALTER COLUMN id SET DEFAULT nextval('public.product_link_review_id_seq'::regclass);


--
-- Name: products id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products ALTER COLUMN id SET DEFAULT nextval('public.products_id_seq'::regclass);


--
-- Name: sample_genotype_calls id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_calls ALTER COLUMN id SET DEFAULT nextval('public.sample_genotype_calls_id_seq'::regclass);


--
-- Name: sample_genotype_plus_minus id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_plus_minus ALTER COLUMN id SET DEFAULT nextval('public.sample_genotype_plus_minus_id_seq'::regclass);


--
-- Name: samples id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples ALTER COLUMN id SET DEFAULT nextval('public.samples_id_seq'::regclass);


--
-- Name: support_tickets id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets ALTER COLUMN id SET DEFAULT nextval('public.support_tickets_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: allele_definition allele_definition_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_definition
    ADD CONSTRAINT allele_definition_pkey PRIMARY KEY (id);


--
-- Name: allele_definition allele_definition_unique; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_definition
    ADD CONSTRAINT allele_definition_unique UNIQUE (genesymbol, name);


--
-- Name: allele_frequency allele_frequency_alleleid_population_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_frequency
    ADD CONSTRAINT allele_frequency_alleleid_population_key UNIQUE (alleleid, population);


--
-- Name: allele_frequency allele_frequency_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_frequency
    ADD CONSTRAINT allele_frequency_pkey PRIMARY KEY (population, alleleid);


--
-- Name: allele_location_value allele_location_value_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_location_value
    ADD CONSTRAINT allele_location_value_pkey PRIMARY KEY (alleledefinitionid, locationid);


--
-- Name: allele allele_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele
    ADD CONSTRAINT allele_pkey PRIMARY KEY (id);


--
-- Name: allele allele_unique; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele
    ADD CONSTRAINT allele_unique UNIQUE (genesymbol, name);


--
-- Name: change_log change_log_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.change_log
    ADD CONSTRAINT change_log_pkey PRIMARY KEY (id);


--
-- Name: change_log_release change_log_release_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.change_log_release
    ADD CONSTRAINT change_log_release_pkey PRIMARY KEY (id);


--
-- Name: sequence_location chromosomelocation_unique; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.sequence_location
    ADD CONSTRAINT chromosomelocation_unique UNIQUE (chromosomelocation);


--
-- Name: drug drug_name_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.drug
    ADD CONSTRAINT drug_name_key UNIQUE (name);


--
-- Name: drug drug_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.drug
    ADD CONSTRAINT drug_pkey PRIMARY KEY (drugid);


--
-- Name: file_artifact file_artifact_filename_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_artifact
    ADD CONSTRAINT file_artifact_filename_key UNIQUE (filename);


--
-- Name: file_artifact_history file_artifact_history_fileid_changedate_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_artifact_history
    ADD CONSTRAINT file_artifact_history_fileid_changedate_key UNIQUE (fileid, changedate);


--
-- Name: file_artifact_history file_artifact_history_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_artifact_history
    ADD CONSTRAINT file_artifact_history_pkey PRIMARY KEY (id);


--
-- Name: file_artifact file_artifact_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_artifact
    ADD CONSTRAINT file_artifact_pkey PRIMARY KEY (id);


--
-- Name: file_note file_note_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_note
    ADD CONSTRAINT file_note_pkey PRIMARY KEY (id);


--
-- Name: flyway_schema_history flyway_schema_history_pk; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.flyway_schema_history
    ADD CONSTRAINT flyway_schema_history_pk PRIMARY KEY (installed_rank);


--
-- Name: gene gene_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene
    ADD CONSTRAINT gene_pkey PRIMARY KEY (symbol);


--
-- Name: gene_result_diplotype gene_result_diplotype_functionphenotypeid_diplotypekey_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result_diplotype
    ADD CONSTRAINT gene_result_diplotype_functionphenotypeid_diplotypekey_key UNIQUE (functionphenotypeid, diplotypekey);


--
-- Name: gene_result_diplotype gene_result_diplotype_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result_diplotype
    ADD CONSTRAINT gene_result_diplotype_pkey PRIMARY KEY (id);


--
-- Name: gene_result gene_result_genesymbol_result_activityscore_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result
    ADD CONSTRAINT gene_result_genesymbol_result_activityscore_key UNIQUE (genesymbol, result, activityscore);


--
-- Name: gene_result_lookup gene_result_lookup_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result_lookup
    ADD CONSTRAINT gene_result_lookup_pkey PRIMARY KEY (id);


--
-- Name: gene_result gene_result_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result
    ADD CONSTRAINT gene_result_pkey PRIMARY KEY (id);


--
-- Name: guideline guideline_clinpgxid_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.guideline
    ADD CONSTRAINT guideline_clinpgxid_key UNIQUE (clinpgxid);


--
-- Name: guideline guideline_name_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.guideline
    ADD CONSTRAINT guideline_name_key UNIQUE (name);


--
-- Name: guideline guideline_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.guideline
    ADD CONSTRAINT guideline_pkey PRIMARY KEY (id);


--
-- Name: guideline guideline_url_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.guideline
    ADD CONSTRAINT guideline_url_key UNIQUE (url);


--
-- Name: pair pair_genesymbol_drugid_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.pair
    ADD CONSTRAINT pair_genesymbol_drugid_key UNIQUE (genesymbol, drugid);


--
-- Name: pair pair_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.pair
    ADD CONSTRAINT pair_pkey PRIMARY KEY (pairid);


--
-- Name: population population_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.population
    ADD CONSTRAINT population_pkey PRIMARY KEY (id);


--
-- Name: publication publication_doi; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_doi UNIQUE (doi);


--
-- Name: publication publication_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_pkey PRIMARY KEY (id);


--
-- Name: publication publication_pmcid; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_pmcid UNIQUE (pmcid);


--
-- Name: publication publication_pmid; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_pmid UNIQUE (pmid);


--
-- Name: publication_supplement publication_supplement_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication_supplement
    ADD CONSTRAINT publication_supplement_pkey PRIMARY KEY (id);


--
-- Name: publication_supplement publication_supplement_publicationid_url_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication_supplement
    ADD CONSTRAINT publication_supplement_publicationid_url_key UNIQUE (publicationid, url);


--
-- Name: publication publication_title_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_title_key UNIQUE (title);


--
-- Name: recommendation recommendation_guidelineid_drugid_population_lookupkey_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.recommendation
    ADD CONSTRAINT recommendation_guidelineid_drugid_population_lookupkey_key UNIQUE (guidelineid, drugid, population, lookupkey);


--
-- Name: recommendation recommendation_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.recommendation
    ADD CONSTRAINT recommendation_pkey PRIMARY KEY (id);


--
-- Name: sequence_location sequence_location_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.sequence_location
    ADD CONSTRAINT sequence_location_pkey PRIMARY KEY (id);


--
-- Name: statistic statistic_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.statistic
    ADD CONSTRAINT statistic_pkey PRIMARY KEY (createdon, stattype);


--
-- Name: term term_category_term_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.term
    ADD CONSTRAINT term_category_term_key UNIQUE (category, term);


--
-- Name: term term_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.term
    ADD CONSTRAINT term_pkey PRIMARY KEY (id);


--
-- Name: test_alert test_alert_drugid_population_lookupkey_key; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.test_alert
    ADD CONSTRAINT test_alert_drugid_population_lookupkey_key UNIQUE (drugid, population, lookupkey);


--
-- Name: test_alert test_alert_pkey; Type: CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.test_alert
    ADD CONSTRAINT test_alert_pkey PRIMARY KEY (id);


--
-- Name: ai_resolution_audit ai_resolution_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_resolution_audit
    ADD CONSTRAINT ai_resolution_audit_pkey PRIMARY KEY (id);


--
-- Name: alembic_version alembic_version_pkc; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.alembic_version
    ADD CONSTRAINT alembic_version_pkc PRIMARY KEY (version_num);


--
-- Name: allele_variant_map allele_variant_map_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allele_variant_map
    ADD CONSTRAINT allele_variant_map_pkey PRIMARY KEY (allele_id, variant_id);


--
-- Name: assay_panel_variants assay_panel_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panel_variants
    ADD CONSTRAINT assay_panel_variants_pkey PRIMARY KEY (panel_id, variant_id);


--
-- Name: assay_panels assay_panels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panels
    ADD CONSTRAINT assay_panels_pkey PRIMARY KEY (id);


--
-- Name: audit_chain_anchors audit_chain_anchors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_chain_anchors
    ADD CONSTRAINT audit_chain_anchors_pkey PRIMARY KEY (id);


--
-- Name: canonical_drugs canonical_drugs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drugs
    ADD CONSTRAINT canonical_drugs_pkey PRIMARY KEY (id);


--
-- Name: cds_hooks_log cds_hooks_log_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cds_hooks_log
    ADD CONSTRAINT cds_hooks_log_pkey PRIMARY KEY (id);


--
-- Name: clinical_audit_logs clinical_audit_logs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_audit_logs
    ADD CONSTRAINT clinical_audit_logs_pkey PRIMARY KEY (id);


--
-- Name: clinical_cds_decisions clinical_cds_decisions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions
    ADD CONSTRAINT clinical_cds_decisions_pkey PRIMARY KEY (id);


--
-- Name: clinical_cds_evaluations clinical_cds_evaluations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations
    ADD CONSTRAINT clinical_cds_evaluations_pkey PRIMARY KEY (id);


--
-- Name: clinical_consult_reports clinical_consult_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_consult_reports
    ADD CONSTRAINT clinical_consult_reports_pkey PRIMARY KEY (id);


--
-- Name: clinical_lab_config clinical_lab_config_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_config
    ADD CONSTRAINT clinical_lab_config_pkey PRIMARY KEY (organization_id);


--
-- Name: clinical_lab_results clinical_lab_results_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results
    ADD CONSTRAINT clinical_lab_results_pkey PRIMARY KEY (id);


--
-- Name: clinical_medication_list clinical_medication_list_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_medication_list
    ADD CONSTRAINT clinical_medication_list_pkey PRIMARY KEY (id);


--
-- Name: clinical_patients clinical_patients_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_patients
    ADD CONSTRAINT clinical_patients_pkey PRIMARY KEY (id);


--
-- Name: clinical_protocol_selections clinical_protocol_selections_patient_id_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections
    ADD CONSTRAINT clinical_protocol_selections_patient_id_key UNIQUE (patient_id);


--
-- Name: clinical_protocol_selections clinical_protocol_selections_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections
    ADD CONSTRAINT clinical_protocol_selections_pkey PRIMARY KEY (id);


--
-- Name: clinical_report_shares clinical_report_shares_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_shares
    ADD CONSTRAINT clinical_report_shares_pkey PRIMARY KEY (id);


--
-- Name: clinical_report_versions clinical_report_versions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_versions
    ADD CONSTRAINT clinical_report_versions_pkey PRIMARY KEY (id);


--
-- Name: clinical_reports clinical_reports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_reports
    ADD CONSTRAINT clinical_reports_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_clinical_variants clinpgx_clinical_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_clinical_variants
    ADD CONSTRAINT clinpgx_clinical_variants_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_drug_labels_by_gene clinpgx_drug_labels_by_gene_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_drug_labels_by_gene
    ADD CONSTRAINT clinpgx_drug_labels_by_gene_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_drug_labels clinpgx_drug_labels_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_drug_labels
    ADD CONSTRAINT clinpgx_drug_labels_pkey PRIMARY KEY (pharmgkb_id);


--
-- Name: clinpgx_genes clinpgx_genes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_genes
    ADD CONSTRAINT clinpgx_genes_pkey PRIMARY KEY (pharmgkb_id);


--
-- Name: clinpgx_guideline_annotations clinpgx_guideline_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_guideline_annotations
    ADD CONSTRAINT clinpgx_guideline_annotations_pkey PRIMARY KEY (guideline_id);


--
-- Name: clinpgx_occurrences clinpgx_occurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_occurrences
    ADD CONSTRAINT clinpgx_occurrences_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_phenotypes clinpgx_phenotypes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_phenotypes
    ADD CONSTRAINT clinpgx_phenotypes_pkey PRIMARY KEY (pharmgkb_id);


--
-- Name: clinpgx_relationships clinpgx_relationships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_relationships
    ADD CONSTRAINT clinpgx_relationships_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_study_parameters clinpgx_study_parameters_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_study_parameters
    ADD CONSTRAINT clinpgx_study_parameters_pkey PRIMARY KEY (study_parameters_id);


--
-- Name: clinpgx_summary_ann_alleles clinpgx_summary_ann_alleles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_alleles
    ADD CONSTRAINT clinpgx_summary_ann_alleles_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_summary_ann_evidence clinpgx_summary_ann_evidence_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_evidence
    ADD CONSTRAINT clinpgx_summary_ann_evidence_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_summary_ann_history clinpgx_summary_ann_history_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_history
    ADD CONSTRAINT clinpgx_summary_ann_history_pkey PRIMARY KEY (id);


--
-- Name: clinpgx_summary_annotations clinpgx_summary_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_annotations
    ADD CONSTRAINT clinpgx_summary_annotations_pkey PRIMARY KEY (summary_annotation_id);


--
-- Name: clinpgx_var_drug_annotations clinpgx_var_drug_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_var_drug_annotations
    ADD CONSTRAINT clinpgx_var_drug_annotations_pkey PRIMARY KEY (variant_annotation_id);


--
-- Name: clinpgx_var_fa_annotations clinpgx_var_fa_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_var_fa_annotations
    ADD CONSTRAINT clinpgx_var_fa_annotations_pkey PRIMARY KEY (variant_annotation_id);


--
-- Name: clinpgx_var_pheno_annotations clinpgx_var_pheno_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_var_pheno_annotations
    ADD CONSTRAINT clinpgx_var_pheno_annotations_pkey PRIMARY KEY (variant_annotation_id);


--
-- Name: clinpgx_variants clinpgx_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_variants
    ADD CONSTRAINT clinpgx_variants_pkey PRIMARY KEY (variant_id);


--
-- Name: clinvar_allele_gene clinvar_allele_gene_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinvar_allele_gene
    ADD CONSTRAINT clinvar_allele_gene_pkey PRIMARY KEY (allele_id, gene_id);


--
-- Name: clinvar_variation_allele clinvar_variation_allele_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinvar_variation_allele
    ADD CONSTRAINT clinvar_variation_allele_pkey PRIMARY KEY (variation_id, allele_id);


--
-- Name: cpic_genes_drugs cpic_genes_drugs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_genes_drugs
    ADD CONSTRAINT cpic_genes_drugs_pkey PRIMARY KEY (id);


--
-- Name: cpic_guidelines cpic_guidelines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_guidelines
    ADD CONSTRAINT cpic_guidelines_pkey PRIMARY KEY (id);


--
-- Name: cpic_provisional_genes_drugs cpic_provisional_genes_drugs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cpic_provisional_genes_drugs
    ADD CONSTRAINT cpic_provisional_genes_drugs_pkey PRIMARY KEY (id);


--
-- Name: data_source_licenses data_source_licenses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_source_licenses
    ADD CONSTRAINT data_source_licenses_pkey PRIMARY KEY (id);


--
-- Name: data_source_licenses data_source_licenses_source_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.data_source_licenses
    ADD CONSTRAINT data_source_licenses_source_key_key UNIQUE (source_key);


--
-- Name: dataset_manifest dataset_manifest_dataset_name_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_manifest
    ADD CONSTRAINT dataset_manifest_dataset_name_key UNIQUE (dataset_name);


--
-- Name: dataset_manifest dataset_manifest_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.dataset_manifest
    ADD CONSTRAINT dataset_manifest_pkey PRIMARY KEY (id);


--
-- Name: drug_aliases drug_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_aliases
    ADD CONSTRAINT drug_aliases_pkey PRIMARY KEY (id);


--
-- Name: drug_components drug_components_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_components
    ADD CONSTRAINT drug_components_pkey PRIMARY KEY (id);


--
-- Name: drug_gene_curation_audit drug_gene_curation_audit_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_gene_curation_audit
    ADD CONSTRAINT drug_gene_curation_audit_pkey PRIMARY KEY (id);


--
-- Name: file_uploads file_uploads_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.file_uploads
    ADD CONSTRAINT file_uploads_pkey PRIMARY KEY (id);


--
-- Name: gene_assay_limitations gene_assay_limitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_assay_limitations
    ADD CONSTRAINT gene_assay_limitations_pkey PRIMARY KEY (id);


--
-- Name: gene_phenotype_map gene_phenotype_map_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_phenotype_map
    ADD CONSTRAINT gene_phenotype_map_pkey PRIMARY KEY (id);


--
-- Name: genotype_quarantine_calls genotype_quarantine_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.genotype_quarantine_calls
    ADD CONSTRAINT genotype_quarantine_calls_pkey PRIMARY KEY (id);


--
-- Name: genotype_quarantine_plus_minus genotype_quarantine_plus_minus_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.genotype_quarantine_plus_minus
    ADD CONSTRAINT genotype_quarantine_plus_minus_pkey PRIMARY KEY (id);


--
-- Name: imgt_hla_alleles imgt_hla_alleles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.imgt_hla_alleles
    ADD CONSTRAINT imgt_hla_alleles_pkey PRIMARY KEY (allele_id);


--
-- Name: knowledge_releases knowledge_releases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases
    ADD CONSTRAINT knowledge_releases_pkey PRIMARY KEY (id);


--
-- Name: knowledge_releases knowledge_releases_release_code_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases
    ADD CONSTRAINT knowledge_releases_release_code_key UNIQUE (release_code);


--
-- Name: master_allele_aliases master_allele_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_allele_aliases
    ADD CONSTRAINT master_allele_aliases_pkey PRIMARY KEY (id);


--
-- Name: master_alleles master_alleles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_alleles
    ADD CONSTRAINT master_alleles_pkey PRIMARY KEY (id);


--
-- Name: master_diagnostic_reference_ranges master_diagnostic_reference_ranges_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_reference_ranges
    ADD CONSTRAINT master_diagnostic_reference_ranges_pkey PRIMARY KEY (id);


--
-- Name: master_diagnostic_test_aliases master_diagnostic_test_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_test_aliases
    ADD CONSTRAINT master_diagnostic_test_aliases_pkey PRIMARY KEY (alias_test_id);


--
-- Name: master_diagnostic_tests master_diagnostic_tests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_tests
    ADD CONSTRAINT master_diagnostic_tests_pkey PRIMARY KEY (id);


--
-- Name: master_drug_interactions master_drug_interactions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_drug_interactions
    ADD CONSTRAINT master_drug_interactions_pkey PRIMARY KEY (id);


--
-- Name: master_genes master_genes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_genes
    ADD CONSTRAINT master_genes_pkey PRIMARY KEY (id);


--
-- Name: master_genes master_genes_symbol_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_genes
    ADD CONSTRAINT master_genes_symbol_key UNIQUE (symbol);


--
-- Name: master_pgx_rules master_pgx_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_pgx_rules
    ADD CONSTRAINT master_pgx_rules_pkey PRIMARY KEY (id);


--
-- Name: master_phenoconversion_rules master_phenoconversion_rules_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_phenoconversion_rules
    ADD CONSTRAINT master_phenoconversion_rules_pkey PRIMARY KEY (id);


--
-- Name: master_specialties master_specialties_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_specialties
    ADD CONSTRAINT master_specialties_pkey PRIMARY KEY (id);


--
-- Name: master_variants master_variants_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_variants
    ADD CONSTRAINT master_variants_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: patient_consents patient_consents_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_consents
    ADD CONSTRAINT patient_consents_pkey PRIMARY KEY (id);


--
-- Name: patient_data_requests patient_data_requests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_data_requests
    ADD CONSTRAINT patient_data_requests_pkey PRIMARY KEY (id);


--
-- Name: patient_pgx_profiles patient_pgx_profiles_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles
    ADD CONSTRAINT patient_pgx_profiles_pkey PRIMARY KEY (id);


--
-- Name: patient_registrations patient_registrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_registrations
    ADD CONSTRAINT patient_registrations_pkey PRIMARY KEY (id);


--
-- Name: patient_vitals_measurements patient_vitals_measurements_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_vitals_measurements
    ADD CONSTRAINT patient_vitals_measurements_pkey PRIMARY KEY (id);


--
-- Name: pgx_ai_fallback_cache pgx_ai_fallback_cache_cache_key_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_ai_fallback_cache
    ADD CONSTRAINT pgx_ai_fallback_cache_cache_key_key UNIQUE (cache_key);


--
-- Name: pgx_ai_fallback_cache pgx_ai_fallback_cache_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_ai_fallback_cache
    ADD CONSTRAINT pgx_ai_fallback_cache_pkey PRIMARY KEY (id);


--
-- Name: pgx_annotations pgx_annotations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_annotations
    ADD CONSTRAINT pgx_annotations_pkey PRIMARY KEY (id);


--
-- Name: pgx_drug_monographs pgx_drug_monographs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_drug_monographs
    ADD CONSTRAINT pgx_drug_monographs_pkey PRIMARY KEY (id);


--
-- Name: pgx_file_mappings pgx_file_mappings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_file_mappings
    ADD CONSTRAINT pgx_file_mappings_pkey PRIMARY KEY (id);


--
-- Name: phenotype_aliases phenotype_aliases_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phenotype_aliases
    ADD CONSTRAINT phenotype_aliases_pkey PRIMARY KEY (id);


--
-- Name: canonical_drug_specialties pk_canonical_drug_specialties; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drug_specialties
    ADD CONSTRAINT pk_canonical_drug_specialties PRIMARY KEY (canonical_drug_id, specialty_id, release_id);


--
-- Name: knowledge_release_genes pk_knowledge_release_genes; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_release_genes
    ADD CONSTRAINT pk_knowledge_release_genes PRIMARY KEY (release_id, gene_symbol);


--
-- Name: product_link_review product_link_review_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_link_review
    ADD CONSTRAINT product_link_review_pkey PRIMARY KEY (id);


--
-- Name: products products_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_pkey PRIMARY KEY (id);


--
-- Name: reference_citations reference_citations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reference_citations
    ADD CONSTRAINT reference_citations_pkey PRIMARY KEY (pmid);


--
-- Name: retired_rsid_mappings retired_rsid_mappings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.retired_rsid_mappings
    ADD CONSTRAINT retired_rsid_mappings_pkey PRIMARY KEY (retired_rsid);


--
-- Name: sample_genotype_calls sample_genotype_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_calls
    ADD CONSTRAINT sample_genotype_calls_pkey PRIMARY KEY (id);


--
-- Name: sample_genotype_calls_typed sample_genotype_calls_typed_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_calls_typed
    ADD CONSTRAINT sample_genotype_calls_typed_pkey PRIMARY KEY (id);


--
-- Name: sample_genotype_plus_minus sample_genotype_plus_minus_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_plus_minus
    ADD CONSTRAINT sample_genotype_plus_minus_pkey PRIMARY KEY (id);


--
-- Name: sample_genotype_plus_minus_typed sample_genotype_plus_minus_typed_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_plus_minus_typed
    ADD CONSTRAINT sample_genotype_plus_minus_typed_pkey PRIMARY KEY (id);


--
-- Name: sample_variant_calls sample_variant_calls_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls
    ADD CONSTRAINT sample_variant_calls_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p0 sample_variant_calls_p0_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p0
    ADD CONSTRAINT sample_variant_calls_p0_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p1 sample_variant_calls_p1_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p1
    ADD CONSTRAINT sample_variant_calls_p1_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p2 sample_variant_calls_p2_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p2
    ADD CONSTRAINT sample_variant_calls_p2_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p3 sample_variant_calls_p3_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p3
    ADD CONSTRAINT sample_variant_calls_p3_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p4 sample_variant_calls_p4_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p4
    ADD CONSTRAINT sample_variant_calls_p4_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p5 sample_variant_calls_p5_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p5
    ADD CONSTRAINT sample_variant_calls_p5_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p6 sample_variant_calls_p6_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p6
    ADD CONSTRAINT sample_variant_calls_p6_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: sample_variant_calls_p7 sample_variant_calls_p7_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_variant_calls_p7
    ADD CONSTRAINT sample_variant_calls_p7_pkey PRIMARY KEY (sample_id, raw_variant_id);


--
-- Name: samples samples_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT samples_pkey PRIMARY KEY (id);


--
-- Name: support_tickets support_tickets_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_pkey PRIMARY KEY (id);


--
-- Name: master_diagnostic_reference_ranges uq_diag_ref_range; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_reference_ranges
    ADD CONSTRAINT uq_diag_ref_range UNIQUE (test_id, age_group, sex, pregnancy_status);


--
-- Name: drug_aliases uq_drug_alias_pair; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_aliases
    ADD CONSTRAINT uq_drug_alias_pair UNIQUE (alias_text, canonical_drug_id);


--
-- Name: drug_components uq_drug_component_pair; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_components
    ADD CONSTRAINT uq_drug_component_pair UNIQUE (parent_drug_id, component_drug_id);


--
-- Name: gene_assay_limitations uq_gene_assay_limitations_gene_rel; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_assay_limitations
    ADD CONSTRAINT uq_gene_assay_limitations_gene_rel UNIQUE (gene_symbol, release_id);


--
-- Name: master_allele_aliases uq_master_allele_aliases; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_allele_aliases
    ADD CONSTRAINT uq_master_allele_aliases UNIQUE (gene_symbol, alias_name);


--
-- Name: phenotype_aliases uq_phenotype_aliases; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phenotype_aliases
    ADD CONSTRAINT uq_phenotype_aliases UNIQUE (gene_symbol, canonical_phenotype, rule_phenotype, release_id);


--
-- Name: samples uq_samples_org_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT uq_samples_org_code UNIQUE (organization_id, sample_code);


--
-- Name: samples uq_samples_sample_code; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT uq_samples_sample_code UNIQUE (sample_code);


--
-- Name: user_refresh_tokens user_refresh_tokens_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_refresh_tokens
    ADD CONSTRAINT user_refresh_tokens_pkey PRIMARY KEY (id);


--
-- Name: user_refresh_tokens user_refresh_tokens_token_hash_key; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_refresh_tokens
    ADD CONSTRAINT user_refresh_tokens_token_hash_key UNIQUE (token_hash);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: change_log_release_key; Type: INDEX; Schema: cpic; Owner: -
--

CREATE UNIQUE INDEX change_log_release_key ON cpic.change_log_release USING btree (type, COALESCE(entityid, ''::text), date, note);


--
-- Name: flyway_schema_history_s_idx; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX flyway_schema_history_s_idx ON cpic.flyway_schema_history USING btree (success);


--
-- Name: idx_fk_cpic_allele_definitionid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_allele_definitionid ON cpic.allele USING btree (definitionid);


--
-- Name: idx_fk_cpic_allele_location_value_locationid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_allele_location_value_locationid ON cpic.allele_location_value USING btree (locationid);


--
-- Name: idx_fk_cpic_drug_guidelineid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_drug_guidelineid ON cpic.drug USING btree (guidelineid);


--
-- Name: idx_fk_cpic_gene_result_lookup_phenotypeid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_gene_result_lookup_phenotypeid ON cpic.gene_result_lookup USING btree (phenotypeid);


--
-- Name: idx_fk_cpic_pair_drugid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_pair_drugid ON cpic.pair USING btree (drugid);


--
-- Name: idx_fk_cpic_pair_guidelineid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_pair_guidelineid ON cpic.pair USING btree (guidelineid);


--
-- Name: idx_fk_cpic_population_publicationid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_population_publicationid ON cpic.population USING btree (publicationid);


--
-- Name: idx_fk_cpic_recommendation_drugid; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_recommendation_drugid ON cpic.recommendation USING btree (drugid);


--
-- Name: idx_fk_cpic_sequence_location_genesymbol; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX idx_fk_cpic_sequence_location_genesymbol ON cpic.sequence_location USING btree (genesymbol);


--
-- Name: publication_guidelineid_idx; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX publication_guidelineid_idx ON cpic.publication USING btree (guidelineid);


--
-- Name: publication_guidelineid_idx1; Type: INDEX; Schema: cpic; Owner: -
--

CREATE INDEX publication_guidelineid_idx1 ON cpic.publication USING btree (guidelineid);


--
-- Name: idx_ai_res_audit_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_res_audit_user ON public.ai_resolution_audit USING btree (user_id);


--
-- Name: idx_ai_resolution_audit_org_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_resolution_audit_org_created ON public.ai_resolution_audit USING btree (organization_id, created_at DESC);


--
-- Name: idx_ai_resolution_audit_request_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_ai_resolution_audit_request_id ON public.ai_resolution_audit USING btree (request_id);


--
-- Name: idx_allele_variant_map_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_allele_variant_map_variant ON public.allele_variant_map USING btree (variant_id);


--
-- Name: idx_apv_panel_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_apv_panel_id ON public.assay_panel_variants USING btree (panel_id);


--
-- Name: idx_assay_panel_variants_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_assay_panel_variants_variant ON public.assay_panel_variants USING btree (variant_id);


--
-- Name: idx_assay_panels_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_assay_panels_release ON public.assay_panels USING btree (release_id);


--
-- Name: idx_audit_chain_anchors_last_audit; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_chain_anchors_last_audit ON public.audit_chain_anchors USING btree (last_audit_id);


--
-- Name: idx_audit_chain_anchors_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_chain_anchors_org ON public.audit_chain_anchors USING btree (organization_id, anchored_at DESC);


--
-- Name: idx_audit_chain_anchors_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_chain_anchors_user ON public.audit_chain_anchors USING btree (anchored_by_user_id);


--
-- Name: idx_audit_logs_action; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_action ON public.clinical_audit_logs USING btree (action);


--
-- Name: idx_audit_logs_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_organization ON public.clinical_audit_logs USING btree (organization_id);


--
-- Name: idx_audit_logs_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_patient ON public.clinical_audit_logs USING btree (patient_id);


--
-- Name: idx_audit_logs_timestamp; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_audit_logs_timestamp ON public.clinical_audit_logs USING btree ("timestamp");


--
-- Name: idx_avm_allele_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_avm_allele_id ON public.allele_variant_map USING btree (allele_id);


--
-- Name: idx_canonical_drug_specialties_release_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_canonical_drug_specialties_release_drug ON public.canonical_drug_specialties USING btree (release_id, canonical_drug_id);


--
-- Name: idx_canonical_drug_specialties_specialty_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_canonical_drug_specialties_specialty_release ON public.canonical_drug_specialties USING btree (specialty_id, release_id);


--
-- Name: idx_canonical_drugs_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_canonical_drugs_name_trgm ON public.canonical_drugs USING gin (canonical_name public.gin_trgm_ops);


--
-- Name: idx_canonical_drugs_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_canonical_drugs_release ON public.canonical_drugs USING btree (release_id);


--
-- Name: idx_canonical_drugs_rxnorm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_canonical_drugs_rxnorm ON public.canonical_drugs USING btree (rxnorm_cui);


--
-- Name: idx_cds_hooks_log_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cds_hooks_log_organization ON public.cds_hooks_log USING btree (organization_id);


--
-- Name: idx_clinical_cds_decisions_eval; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_decisions_eval ON public.clinical_cds_decisions USING btree (organization_id, evaluation_id, decided_at DESC);


--
-- Name: idx_clinical_cds_decisions_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_decisions_org ON public.clinical_cds_decisions USING btree (organization_id);


--
-- Name: idx_clinical_cds_decisions_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_decisions_patient ON public.clinical_cds_decisions USING btree (patient_id);


--
-- Name: idx_clinical_cds_decisions_report_ai_item; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_decisions_report_ai_item ON public.clinical_cds_decisions USING btree (report_id, ai_item_key) WHERE (report_id IS NOT NULL);


--
-- Name: idx_clinical_cds_decisions_signer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_decisions_signer ON public.clinical_cds_decisions USING btree (signed_by_user_id);


--
-- Name: idx_clinical_cds_evals_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_evals_release ON public.clinical_cds_evaluations USING btree (release_id);


--
-- Name: idx_clinical_cds_evals_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_evals_specialty ON public.clinical_cds_evaluations USING btree (specialty_id);


--
-- Name: idx_clinical_cds_evaluations_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_evaluations_organization ON public.clinical_cds_evaluations USING btree (organization_id);


--
-- Name: idx_clinical_cds_evaluations_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_cds_evaluations_specialty ON public.clinical_cds_evaluations USING btree (specialty_id);


--
-- Name: idx_clinical_consult_reports_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_consult_reports_org ON public.clinical_consult_reports USING btree (organization_id);


--
-- Name: idx_clinical_consult_reports_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_consult_reports_organization ON public.clinical_consult_reports USING btree (organization_id);


--
-- Name: idx_clinical_consult_reports_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_consult_reports_patient ON public.clinical_consult_reports USING btree (patient_id);


--
-- Name: idx_clinical_lab_canonical_test; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_lab_canonical_test ON public.clinical_lab_results USING btree (canonical_test_id);


--
-- Name: idx_clinical_lab_results_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_lab_results_org ON public.clinical_lab_results USING btree (organization_id);


--
-- Name: idx_clinical_lab_results_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_lab_results_organization ON public.clinical_lab_results USING btree (organization_id);


--
-- Name: idx_clinical_lab_results_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_lab_results_specialty ON public.clinical_lab_results USING btree (specialty_id);


--
-- Name: idx_clinical_med_list_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_med_list_org ON public.clinical_medication_list USING btree (organization_id);


--
-- Name: idx_clinical_medication_list_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_medication_list_organization ON public.clinical_medication_list USING btree (organization_id);


--
-- Name: idx_clinical_patients_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_patients_name ON public.clinical_patients USING btree (name);


--
-- Name: idx_clinical_patients_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_patients_organization ON public.clinical_patients USING btree (organization_id);


--
-- Name: idx_clinical_patients_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_patients_specialty ON public.clinical_patients USING btree (specialty_id);


--
-- Name: idx_clinical_protocol_sel_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_protocol_sel_org ON public.clinical_protocol_selections USING btree (organization_id);


--
-- Name: idx_clinical_protocol_sel_spec; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_protocol_sel_spec ON public.clinical_protocol_selections USING btree (specialty_id);


--
-- Name: idx_clinical_protocol_selections_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_protocol_selections_organization ON public.clinical_protocol_selections USING btree (organization_id);


--
-- Name: idx_clinical_protocol_selections_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_protocol_selections_specialty ON public.clinical_protocol_selections USING btree (specialty_id);


--
-- Name: idx_clinical_report_shares_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_report_shares_org ON public.clinical_report_shares USING btree (organization_id);


--
-- Name: idx_clinical_report_shares_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_report_shares_organization ON public.clinical_report_shares USING btree (organization_id);


--
-- Name: idx_clinical_report_versions_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_report_versions_org ON public.clinical_report_versions USING btree (organization_id);


--
-- Name: idx_clinical_report_versions_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_report_versions_organization ON public.clinical_report_versions USING btree (organization_id);


--
-- Name: idx_clinical_reports_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_org ON public.clinical_reports USING btree (organization_id);


--
-- Name: idx_clinical_reports_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_patient ON public.clinical_reports USING btree (patient_id);


--
-- Name: idx_clinical_reports_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_release ON public.clinical_reports USING btree (release_id);


--
-- Name: idx_clinical_reports_signer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_signer ON public.clinical_reports USING btree (signed_by_user_id);


--
-- Name: idx_clinical_reports_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_status ON public.clinical_reports USING btree (status);


--
-- Name: idx_clinical_reports_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinical_reports_type ON public.clinical_reports USING btree (report_type);


--
-- Name: idx_clinpgx_cv_chemicals; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_cv_chemicals ON public.clinpgx_clinical_variants USING btree (chemicals);


--
-- Name: idx_clinpgx_cv_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_cv_gene ON public.clinpgx_clinical_variants USING btree (gene);


--
-- Name: idx_clinpgx_cv_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_cv_variant ON public.clinpgx_clinical_variants USING btree (variant);


--
-- Name: idx_clinpgx_dl_chemicals; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_dl_chemicals ON public.clinpgx_drug_labels USING btree (chemicals);


--
-- Name: idx_clinpgx_dl_genes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_dl_genes ON public.clinpgx_drug_labels USING btree (genes);


--
-- Name: idx_clinpgx_dl_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_dl_source ON public.clinpgx_drug_labels USING btree (source);


--
-- Name: idx_clinpgx_dlbg_gene_symbol; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_dlbg_gene_symbol ON public.clinpgx_drug_labels_by_gene USING btree (gene_symbol);


--
-- Name: idx_clinpgx_ga_chems_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_ga_chems_gin ON public.clinpgx_guideline_annotations USING gin (related_chemicals);


--
-- Name: idx_clinpgx_ga_genes_gin; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_ga_genes_gin ON public.clinpgx_guideline_annotations USING gin (related_genes);


--
-- Name: idx_clinpgx_ga_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_ga_source ON public.clinpgx_guideline_annotations USING btree (source);


--
-- Name: idx_clinpgx_genes_cpic; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_genes_cpic ON public.clinpgx_genes USING btree (has_cpic_dosing_guideline);


--
-- Name: idx_clinpgx_genes_symbol; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_genes_symbol ON public.clinpgx_genes USING btree (symbol);


--
-- Name: idx_clinpgx_occ_object; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_occ_object ON public.clinpgx_occurrences USING btree (object_type, object_id);


--
-- Name: idx_clinpgx_occ_source; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_occ_source ON public.clinpgx_occurrences USING btree (source_id);


--
-- Name: idx_clinpgx_phenotypes_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_phenotypes_name ON public.clinpgx_phenotypes USING btree (name);


--
-- Name: idx_clinpgx_rel_e1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_rel_e1 ON public.clinpgx_relationships USING btree (entity1_type, entity1_name);


--
-- Name: idx_clinpgx_rel_e2; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_rel_e2 ON public.clinpgx_relationships USING btree (entity2_type, entity2_name);


--
-- Name: idx_clinpgx_sa_drugs; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sa_drugs ON public.clinpgx_summary_annotations USING btree (drugs);


--
-- Name: idx_clinpgx_sa_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sa_gene ON public.clinpgx_summary_annotations USING btree (gene);


--
-- Name: idx_clinpgx_sa_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sa_variant ON public.clinpgx_summary_annotations USING btree (variant_haplotypes);


--
-- Name: idx_clinpgx_saa_ann_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_saa_ann_id ON public.clinpgx_summary_ann_alleles USING btree (summary_annotation_id);


--
-- Name: idx_clinpgx_sae_ann_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sae_ann_id ON public.clinpgx_summary_ann_evidence USING btree (summary_annotation_id);


--
-- Name: idx_clinpgx_sae_pmid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sae_pmid ON public.clinpgx_summary_ann_evidence USING btree (pmid);


--
-- Name: idx_clinpgx_sah_ann_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sah_ann_id ON public.clinpgx_summary_ann_history USING btree (summary_annotation_id);


--
-- Name: idx_clinpgx_sp_var_ann_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_sp_var_ann_id ON public.clinpgx_study_parameters USING btree (variant_annotation_id);


--
-- Name: idx_clinpgx_variants_genes; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_variants_genes ON public.clinpgx_variants USING btree (gene_symbols);


--
-- Name: idx_clinpgx_variants_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_variants_name ON public.clinpgx_variants USING btree (variant_name);


--
-- Name: idx_clinpgx_vda_drugs; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vda_drugs ON public.clinpgx_var_drug_annotations USING btree (drugs);


--
-- Name: idx_clinpgx_vda_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vda_gene ON public.clinpgx_var_drug_annotations USING btree (gene);


--
-- Name: idx_clinpgx_vda_pmid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vda_pmid ON public.clinpgx_var_drug_annotations USING btree (pmid);


--
-- Name: idx_clinpgx_vfa_drugs; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vfa_drugs ON public.clinpgx_var_fa_annotations USING btree (drugs);


--
-- Name: idx_clinpgx_vfa_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vfa_gene ON public.clinpgx_var_fa_annotations USING btree (gene);


--
-- Name: idx_clinpgx_vpa_drugs; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vpa_drugs ON public.clinpgx_var_pheno_annotations USING btree (drugs);


--
-- Name: idx_clinpgx_vpa_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vpa_gene ON public.clinpgx_var_pheno_annotations USING btree (gene);


--
-- Name: idx_clinpgx_vpa_pmid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinpgx_vpa_pmid ON public.clinpgx_var_pheno_annotations USING btree (pmid);


--
-- Name: idx_clinvar_ag_allele; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinvar_ag_allele ON public.clinvar_allele_gene USING btree (allele_id);


--
-- Name: idx_clinvar_ag_symbol; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinvar_ag_symbol ON public.clinvar_allele_gene USING btree (symbol);


--
-- Name: idx_clinvar_va_allele; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinvar_va_allele ON public.clinvar_variation_allele USING btree (allele_id);


--
-- Name: idx_clinvar_va_variation; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_clinvar_va_variation ON public.clinvar_variation_allele USING btree (variation_id);


--
-- Name: idx_cpic_gd_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpic_gd_drug ON public.cpic_genes_drugs USING btree (drug);


--
-- Name: idx_cpic_gd_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpic_gd_gene ON public.cpic_genes_drugs USING btree (gene);


--
-- Name: idx_cpic_prov_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpic_prov_drug ON public.cpic_provisional_genes_drugs USING btree (drug);


--
-- Name: idx_cpic_prov_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_cpic_prov_gene ON public.cpic_provisional_genes_drugs USING btree (gene);


--
-- Name: idx_drug_aliases_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_drug_aliases_lower ON public.drug_aliases USING btree (lower(btrim(alias_text)));


--
-- Name: idx_drug_aliases_text_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_drug_aliases_text_trgm ON public.drug_aliases USING gin (alias_text public.gin_trgm_ops);


--
-- Name: idx_drug_components_component; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_drug_components_component ON public.drug_components USING btree (component_drug_id);


--
-- Name: idx_drug_components_parent; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_drug_components_parent ON public.drug_components USING btree (parent_drug_id);


--
-- Name: idx_evaluations_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_evaluations_patient ON public.clinical_cds_evaluations USING btree (patient_id);


--
-- Name: idx_file_uploads_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_file_uploads_created_at ON public.file_uploads USING btree (created_at);


--
-- Name: idx_file_uploads_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_file_uploads_org ON public.file_uploads USING btree (organization_id);


--
-- Name: idx_file_uploads_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_file_uploads_organization ON public.file_uploads USING btree (organization_id);


--
-- Name: idx_file_uploads_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_file_uploads_status ON public.file_uploads USING btree (status);


--
-- Name: idx_file_uploads_uploader; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_file_uploads_uploader ON public.file_uploads USING btree (uploaded_by);


--
-- Name: idx_fk_public_clinical_cds_decisions_evaluation_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_clinical_cds_decisions_evaluation_id ON public.clinical_cds_decisions USING btree (evaluation_id);


--
-- Name: idx_fk_public_patient_consents_patient_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_consents_patient_id ON public.patient_consents USING btree (patient_id);


--
-- Name: idx_fk_public_patient_data_requests_patient_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_data_requests_patient_id ON public.patient_data_requests USING btree (patient_id);


--
-- Name: idx_fk_public_patient_pgx_profiles_gene_symbol; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_pgx_profiles_gene_symbol ON public.patient_pgx_profiles USING btree (gene_symbol);


--
-- Name: idx_fk_public_patient_pgx_profiles_patient_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_pgx_profiles_patient_id ON public.patient_pgx_profiles USING btree (patient_id);


--
-- Name: idx_fk_public_patient_pgx_profiles_sample_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_pgx_profiles_sample_id ON public.patient_pgx_profiles USING btree (sample_id);


--
-- Name: idx_fk_public_patient_vitals_measurements_patient_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_patient_vitals_measurements_patient_id ON public.patient_vitals_measurements USING btree (patient_id);


--
-- Name: idx_fk_public_sample_variant_calls_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_master_variant_id ON ONLY public.sample_variant_calls USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p0_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p0_master_variant_id ON public.sample_variant_calls_p0 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p1_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p1_master_variant_id ON public.sample_variant_calls_p1 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p2_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p2_master_variant_id ON public.sample_variant_calls_p2 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p3_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p3_master_variant_id ON public.sample_variant_calls_p3 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p4_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p4_master_variant_id ON public.sample_variant_calls_p4 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p5_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p5_master_variant_id ON public.sample_variant_calls_p5 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p6_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p6_master_variant_id ON public.sample_variant_calls_p6 USING btree (master_variant_id);


--
-- Name: idx_fk_public_sample_variant_calls_p7_master_variant_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_sample_variant_calls_p7_master_variant_id ON public.sample_variant_calls_p7 USING btree (master_variant_id);


--
-- Name: idx_fk_public_samples_uploaded_by_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_fk_public_samples_uploaded_by_user_id ON public.samples USING btree (uploaded_by_user_id);


--
-- Name: idx_gene_assay_limitations_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gene_assay_limitations_release ON public.gene_assay_limitations USING btree (release_id);


--
-- Name: idx_gene_phenotype_map_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gene_phenotype_map_release ON public.gene_phenotype_map USING btree (release_id);


--
-- Name: idx_gpm_gene_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_gpm_gene_release ON public.gene_phenotype_map USING btree (gene_symbol, release_id);


--
-- Name: idx_imgt_hla_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_imgt_hla_gene ON public.imgt_hla_alleles USING btree (gene_symbol, allele);


--
-- Name: idx_interactions_drug_a; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_interactions_drug_a ON public.master_drug_interactions USING btree (drug_a);


--
-- Name: idx_interactions_drug_b; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_interactions_drug_b ON public.master_drug_interactions USING btree (drug_b);


--
-- Name: idx_knowledge_release_genes_symbol; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_knowledge_release_genes_symbol ON public.knowledge_release_genes USING btree (gene_symbol);


--
-- Name: idx_knowledge_releases_prep_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_knowledge_releases_prep_user ON public.knowledge_releases USING btree (prepared_by_user_id);


--
-- Name: idx_knowledge_releases_ret_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_knowledge_releases_ret_user ON public.knowledge_releases USING btree (retired_by_user_id);


--
-- Name: idx_knowledge_releases_val_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_knowledge_releases_val_user ON public.knowledge_releases USING btree (validated_by_user_id);


--
-- Name: idx_lab_results_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lab_results_patient ON public.clinical_lab_results USING btree (patient_id);


--
-- Name: idx_lab_results_test; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_lab_results_test ON public.clinical_lab_results USING btree (test_id);


--
-- Name: idx_master_allele_aliases_allele; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_allele_aliases_allele ON public.master_allele_aliases USING btree (allele_id);


--
-- Name: idx_master_alleles_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_alleles_gene ON public.master_alleles USING btree (gene_symbol);


--
-- Name: idx_master_alleles_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_alleles_release ON public.master_alleles USING btree (release_id);


--
-- Name: idx_master_ddi_drug_a_canon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_ddi_drug_a_canon ON public.master_drug_interactions USING btree (drug_a_canonical_id);


--
-- Name: idx_master_ddi_drug_b_canon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_ddi_drug_b_canon ON public.master_drug_interactions USING btree (drug_b_canonical_id);


--
-- Name: idx_master_ddi_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_ddi_release ON public.master_drug_interactions USING btree (release_id);


--
-- Name: idx_master_diag_alias_canon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_alias_canon ON public.master_diagnostic_test_aliases USING btree (canonical_test_id);


--
-- Name: idx_master_diag_alias_leg_spec; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_alias_leg_spec ON public.master_diagnostic_test_aliases USING btree (legacy_specialty_id);


--
-- Name: idx_master_diag_aliases_canonical; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_aliases_canonical ON public.master_diagnostic_test_aliases USING btree (canonical_test_id);


--
-- Name: idx_master_diag_aliases_legacy_spec; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_aliases_legacy_spec ON public.master_diagnostic_test_aliases USING btree (legacy_specialty_id);


--
-- Name: idx_master_diag_ref_test; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_ref_test ON public.master_diagnostic_reference_ranges USING btree (test_id);


--
-- Name: idx_master_diag_tests_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_tests_name_trgm ON public.master_diagnostic_tests USING gin (name public.gin_trgm_ops);


--
-- Name: idx_master_diag_tests_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_tests_release ON public.master_diagnostic_tests USING btree (release_id);


--
-- Name: idx_master_diag_tests_spec; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_diag_tests_spec ON public.master_diagnostic_tests USING btree (specialty_id);


--
-- Name: idx_master_genes_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_genes_release ON public.master_genes USING btree (release_id);


--
-- Name: idx_master_pgx_rules_canon_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pgx_rules_canon_drug ON public.master_pgx_rules USING btree (canonical_drug_id);


--
-- Name: idx_master_pgx_rules_needs_tier_review; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pgx_rules_needs_tier_review ON public.master_pgx_rules USING btree (needs_tier_review) WHERE (needs_tier_review = true);


--
-- Name: idx_master_pgx_rules_population; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pgx_rules_population ON public.master_pgx_rules USING btree (population) WHERE (population IS NOT NULL);


--
-- Name: idx_master_pgx_rules_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pgx_rules_release ON public.master_pgx_rules USING btree (release_id);


--
-- Name: idx_master_pgx_rules_review_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pgx_rules_review_status ON public.master_pgx_rules USING btree (review_status);


--
-- Name: idx_master_pheno_canon_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pheno_canon_drug ON public.master_phenoconversion_rules USING btree (perpetrator_canonical_id);


--
-- Name: idx_master_pheno_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_pheno_release ON public.master_phenoconversion_rules USING btree (release_id);


--
-- Name: idx_master_specialties_canon; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_specialties_canon ON public.master_specialties USING btree (canonical_specialty_id);


--
-- Name: idx_master_tests_specialty; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_tests_specialty ON public.master_diagnostic_tests USING btree (specialty_id);


--
-- Name: idx_master_variants_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_variants_gene ON public.master_variants USING btree (gene_symbol);


--
-- Name: idx_master_variants_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_variants_release ON public.master_variants USING btree (release_id);


--
-- Name: idx_master_variants_rsid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_master_variants_rsid ON public.master_variants USING btree (rsid);


--
-- Name: idx_med_list_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_med_list_patient ON public.clinical_medication_list USING btree (patient_id);


--
-- Name: idx_monographs_canonical_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_monographs_canonical_drug ON public.pgx_drug_monographs USING btree (canonical_drug_id);


--
-- Name: idx_patient_consents_actor; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_consents_actor ON public.patient_consents USING btree (actor_user_id);


--
-- Name: idx_patient_consents_lookup; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_consents_lookup ON public.patient_consents USING btree (organization_id, patient_id, scope, recorded_at DESC, id DESC);


--
-- Name: idx_patient_data_req_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_data_req_org ON public.patient_data_requests USING btree (organization_id);


--
-- Name: idx_patient_data_req_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_data_req_user ON public.patient_data_requests USING btree (requested_by_user_id);


--
-- Name: idx_patient_data_requests_org_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_data_requests_org_patient ON public.patient_data_requests USING btree (organization_id, patient_id, created_at DESC);


--
-- Name: idx_patient_pgx_profiles_org_pt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_pgx_profiles_org_pt ON public.patient_pgx_profiles USING btree (organization_id, patient_id);


--
-- Name: idx_patient_reg_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_reg_org ON public.patient_registrations USING btree (organization_id);


--
-- Name: idx_patient_reg_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_reg_user_id ON public.patient_registrations USING btree (user_id);


--
-- Name: idx_patient_registrations_clinical_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_registrations_clinical_patient ON public.patient_registrations USING btree (clinical_patient_id);


--
-- Name: idx_patient_registrations_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_registrations_organization ON public.patient_registrations USING btree (organization_id);


--
-- Name: idx_patient_vitals_org_pt; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_patient_vitals_org_pt ON public.patient_vitals_measurements USING btree (organization_id, patient_id, recorded_at DESC);


--
-- Name: idx_pgx_annotations_chem_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_annotations_chem_lower ON public.pgx_annotations USING btree (lower(btrim(chemical_name)));


--
-- Name: idx_pgx_annotations_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_annotations_release ON public.pgx_annotations USING btree (release_id);


--
-- Name: idx_pgx_chemical_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_chemical_name ON public.pgx_annotations USING btree (chemical_name);


--
-- Name: idx_pgx_chemical_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_chemical_name_trgm ON public.pgx_annotations USING gin (chemical_name public.gin_trgm_ops);


--
-- Name: idx_pgx_drug_monographs_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_drug_monographs_release ON public.pgx_drug_monographs USING btree (release_id);


--
-- Name: idx_pgx_file_map_confirmer; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_file_map_confirmer ON public.pgx_file_mappings USING btree (confirmed_by_user_id);


--
-- Name: idx_pgx_file_map_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_file_map_user ON public.pgx_file_mappings USING btree (user_id);


--
-- Name: idx_pgx_file_mappings_org_req; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_file_mappings_org_req ON public.pgx_file_mappings USING btree (organization_id, request_id);


--
-- Name: idx_pgx_raw_data; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_raw_data ON public.pgx_annotations USING gin (raw_data);


--
-- Name: idx_pgx_row_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_pgx_row_hash ON public.pgx_annotations USING btree (row_hash);


--
-- Name: idx_pgx_rules_class; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_rules_class ON public.master_pgx_rules USING btree (rule_class);


--
-- Name: idx_pgx_rules_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_rules_drug ON public.master_pgx_rules USING btree (drug_name);


--
-- Name: idx_pgx_rules_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_pgx_rules_gene ON public.master_pgx_rules USING btree (gene_symbol);


--
-- Name: idx_phenoconv_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phenoconv_drug ON public.master_phenoconversion_rules USING btree (perpetrator_drug);


--
-- Name: idx_phenoconv_enzyme; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phenoconv_enzyme ON public.master_phenoconversion_rules USING btree (target_enzyme);


--
-- Name: idx_phenotype_aliases_gene_rel; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phenotype_aliases_gene_rel ON public.phenotype_aliases USING btree (gene_symbol, release_id);


--
-- Name: idx_phenotype_aliases_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_phenotype_aliases_release ON public.phenotype_aliases USING btree (release_id);


--
-- Name: idx_product_link_review_candidate_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_link_review_candidate_drug ON public.product_link_review USING btree (candidate_canonical_drug_id);


--
-- Name: idx_product_link_review_product; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_link_review_product ON public.product_link_review USING btree (product_id);


--
-- Name: idx_product_link_review_status; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_product_link_review_status ON public.product_link_review USING btree (status);


--
-- Name: idx_products_alpha; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_alpha ON public.products USING btree (alpha_section);


--
-- Name: idx_products_brand_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_brand_trgm ON public.products USING gin (brand public.gin_trgm_ops);


--
-- Name: idx_products_canonical_drug; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_canonical_drug ON public.products USING btree (canonical_drug_id);


--
-- Name: idx_products_category; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_category ON public.products USING btree (category);


--
-- Name: idx_products_generic_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_generic_trgm ON public.products USING gin (generic_name public.gin_trgm_ops);


--
-- Name: idx_products_name_trgm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_name_trgm ON public.products USING gin (name public.gin_trgm_ops);


--
-- Name: idx_products_original_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_original_id ON public.products USING btree (original_id);


--
-- Name: idx_products_row_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX idx_products_row_hash ON public.products USING btree (row_hash);


--
-- Name: idx_products_type; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_products_type ON public.products USING btree (product_type);


--
-- Name: idx_reference_citations_license_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_reference_citations_license_id ON public.reference_citations USING btree (license_id);


--
-- Name: idx_report_shares_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_shares_report ON public.clinical_report_shares USING btree (report_id);


--
-- Name: idx_report_versions_report; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_report_versions_report ON public.clinical_report_versions USING btree (report_id);


--
-- Name: idx_retired_rsid_canonical; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_retired_rsid_canonical ON public.retired_rsid_mappings USING btree (canonical_rsid);


--
-- Name: idx_samples_patient; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_samples_patient ON public.samples USING btree (patient_id);


--
-- Name: idx_sgc_sample_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sgc_sample_variant ON public.sample_genotype_calls USING btree (sample_id, variant_id);


--
-- Name: idx_sgct_rsid; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sgct_rsid ON public.sample_genotype_calls_typed USING btree (rsid);


--
-- Name: idx_sgct_sample_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sgct_sample_id ON public.sample_genotype_calls_typed USING btree (sample_id);


--
-- Name: idx_sgpm_sample_marker; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sgpm_sample_marker ON public.sample_genotype_plus_minus USING btree (sample_id, marker_name);


--
-- Name: idx_sgpmt_sample_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_sgpmt_sample_id ON public.sample_genotype_plus_minus_typed USING btree (sample_id);


--
-- Name: idx_support_tickets_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_support_tickets_org ON public.support_tickets USING btree (organization_id);


--
-- Name: idx_support_tickets_org_created; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_support_tickets_org_created ON public.support_tickets USING btree (organization_id, created_at DESC);


--
-- Name: idx_support_tickets_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_support_tickets_user ON public.support_tickets USING btree (user_id);


--
-- Name: idx_svc_master_variant; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_svc_master_variant ON ONLY public.sample_variant_calls USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: idx_svc_rsid_norm; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_svc_rsid_norm ON ONLY public.sample_variant_calls USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: idx_user_refresh_tokens_org; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_refresh_tokens_org ON public.user_refresh_tokens USING btree (organization_id);


--
-- Name: idx_user_refresh_tokens_replaced; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_refresh_tokens_replaced ON public.user_refresh_tokens USING btree (replaced_by_id);


--
-- Name: idx_user_refresh_tokens_user; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_user_refresh_tokens_user ON public.user_refresh_tokens USING btree (user_id, revoked_at);


--
-- Name: idx_users_organization; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX idx_users_organization ON public.users USING btree (organization_id);


--
-- Name: ix_canonical_drugs_atc_code; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_canonical_drugs_atc_code ON public.canonical_drugs USING btree (atc_code);


--
-- Name: ix_drug_aliases_canonical_drug_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_drug_aliases_canonical_drug_id ON public.drug_aliases USING btree (canonical_drug_id);


--
-- Name: ix_pgx_drug_monographs_cpic_level; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pgx_drug_monographs_cpic_level ON public.pgx_drug_monographs USING btree (cpic_level);


--
-- Name: ix_pgx_drug_monographs_drug_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pgx_drug_monographs_drug_id ON public.pgx_drug_monographs USING btree (drug_id);


--
-- Name: ix_pgx_drug_monographs_drug_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pgx_drug_monographs_drug_name ON public.pgx_drug_monographs USING btree (drug_name);


--
-- Name: ix_pgx_drug_monographs_pgx_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX ix_pgx_drug_monographs_pgx_gene ON public.pgx_drug_monographs USING btree (pgx_gene);


--
-- Name: sample_variant_calls_p0_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p0_master_variant_id_idx ON public.sample_variant_calls_p0 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p0_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p0_master_variant_id_idx1 ON public.sample_variant_calls_p0 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p0_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p0_rsid_normalized_idx ON public.sample_variant_calls_p0 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p1_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p1_master_variant_id_idx ON public.sample_variant_calls_p1 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p1_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p1_master_variant_id_idx1 ON public.sample_variant_calls_p1 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p1_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p1_rsid_normalized_idx ON public.sample_variant_calls_p1 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p2_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p2_master_variant_id_idx ON public.sample_variant_calls_p2 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p2_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p2_master_variant_id_idx1 ON public.sample_variant_calls_p2 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p2_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p2_rsid_normalized_idx ON public.sample_variant_calls_p2 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p3_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p3_master_variant_id_idx ON public.sample_variant_calls_p3 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p3_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p3_master_variant_id_idx1 ON public.sample_variant_calls_p3 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p3_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p3_rsid_normalized_idx ON public.sample_variant_calls_p3 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p4_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p4_master_variant_id_idx ON public.sample_variant_calls_p4 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p4_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p4_master_variant_id_idx1 ON public.sample_variant_calls_p4 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p4_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p4_rsid_normalized_idx ON public.sample_variant_calls_p4 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p5_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p5_master_variant_id_idx ON public.sample_variant_calls_p5 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p5_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p5_master_variant_id_idx1 ON public.sample_variant_calls_p5 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p5_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p5_rsid_normalized_idx ON public.sample_variant_calls_p5 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p6_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p6_master_variant_id_idx ON public.sample_variant_calls_p6 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p6_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p6_master_variant_id_idx1 ON public.sample_variant_calls_p6 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p6_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p6_rsid_normalized_idx ON public.sample_variant_calls_p6 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: sample_variant_calls_p7_master_variant_id_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p7_master_variant_id_idx ON public.sample_variant_calls_p7 USING btree (master_variant_id) WHERE (master_variant_id IS NOT NULL);


--
-- Name: sample_variant_calls_p7_master_variant_id_idx1; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p7_master_variant_id_idx1 ON public.sample_variant_calls_p7 USING btree (master_variant_id);


--
-- Name: sample_variant_calls_p7_rsid_normalized_idx; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX sample_variant_calls_p7_rsid_normalized_idx ON public.sample_variant_calls_p7 USING btree (rsid_normalized) WHERE (rsid_normalized IS NOT NULL);


--
-- Name: uq_assay_panels_release_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_assay_panels_release_code ON public.assay_panels USING btree (release_id, panel_code) WHERE (release_id IS NOT NULL);


--
-- Name: uq_canonical_drugs_name_normalized; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_canonical_drugs_name_normalized ON public.canonical_drugs USING btree (lower(btrim(canonical_name)));


--
-- Name: uq_clinical_patients_org_mrn; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_clinical_patients_org_mrn ON public.clinical_patients USING btree (organization_id, mrn) WHERE ((mrn IS NOT NULL) AND (mrn <> ''::text));


--
-- Name: uq_clinical_report_shares_token_hash; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_clinical_report_shares_token_hash ON public.clinical_report_shares USING btree (token_hash) WHERE (token_hash IS NOT NULL);


--
-- Name: uq_clinpgx_clinical_variants_nat; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_clinpgx_clinical_variants_nat ON public.clinpgx_clinical_variants USING btree (COALESCE(variant, ''::text), COALESCE(gene, ''::text), COALESCE(chemicals, ''::text), COALESCE(type, ''::text), COALESCE(level_of_evidence, ''::text), COALESCE(phenotypes, ''::text));


--
-- Name: uq_drug_alias_unambiguous; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_drug_alias_unambiguous ON public.drug_aliases USING btree (lower(btrim(alias_text))) WHERE (is_ambiguous = false);


--
-- Name: uq_master_alleles_gene_name_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_alleles_gene_name_lower ON public.master_alleles USING btree (gene_symbol, lower(btrim(allele_name)), release_id);


--
-- Name: uq_master_ddi_pair_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_ddi_pair_scope ON public.master_drug_interactions USING btree (COALESCE(release_id, (0)::bigint), LEAST(lower(drug_a), lower(drug_b)), GREATEST(lower(drug_a), lower(drug_b)));


--
-- Name: uq_master_pgx_rules_cpic_rec; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_pgx_rules_cpic_rec ON public.master_pgx_rules USING btree (release_id, cpic_recommendation_id) WHERE ((cpic_recommendation_id IS NOT NULL) AND (approval_status <> 'superseded'::text));


--
-- Name: uq_master_pgx_rules_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_pgx_rules_scope ON public.master_pgx_rules USING btree (COALESCE(release_id, (0)::bigint), lower(gene_symbol), lower(allele_or_phenotype), lower(drug_name), lower(COALESCE(recommendation_key, ''::text)), COALESCE(cpic_recommendation_id, (0)::bigint)) WHERE (approval_status <> 'superseded'::text);


--
-- Name: uq_master_pheno_scope; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_pheno_scope ON public.master_phenoconversion_rules USING btree (COALESCE(release_id, (0)::bigint), lower(perpetrator_drug), lower(target_enzyme));


--
-- Name: uq_master_variants_rsid_gene; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_master_variants_rsid_gene ON public.master_variants USING btree (gene_symbol, lower(rsid), release_id) WHERE ((rsid IS NOT NULL) AND (rsid <> ''::text));


--
-- Name: uq_one_active_release; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_one_active_release ON public.knowledge_releases USING btree ((true)) WHERE is_active;


--
-- Name: uq_report_versions_report_version; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_report_versions_report_version ON public.clinical_report_versions USING btree (report_id, version);


--
-- Name: uq_users_email_lower; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX uq_users_email_lower ON public.users USING btree (lower(btrim((email)::text)));


--
-- Name: sample_variant_calls_p0_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p0_master_variant_id_idx;


--
-- Name: sample_variant_calls_p0_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p0_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p0_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p0_pkey;


--
-- Name: sample_variant_calls_p0_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p0_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p1_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p1_master_variant_id_idx;


--
-- Name: sample_variant_calls_p1_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p1_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p1_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p1_pkey;


--
-- Name: sample_variant_calls_p1_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p1_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p2_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p2_master_variant_id_idx;


--
-- Name: sample_variant_calls_p2_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p2_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p2_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p2_pkey;


--
-- Name: sample_variant_calls_p2_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p2_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p3_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p3_master_variant_id_idx;


--
-- Name: sample_variant_calls_p3_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p3_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p3_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p3_pkey;


--
-- Name: sample_variant_calls_p3_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p3_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p4_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p4_master_variant_id_idx;


--
-- Name: sample_variant_calls_p4_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p4_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p4_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p4_pkey;


--
-- Name: sample_variant_calls_p4_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p4_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p5_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p5_master_variant_id_idx;


--
-- Name: sample_variant_calls_p5_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p5_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p5_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p5_pkey;


--
-- Name: sample_variant_calls_p5_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p5_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p6_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p6_master_variant_id_idx;


--
-- Name: sample_variant_calls_p6_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p6_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p6_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p6_pkey;


--
-- Name: sample_variant_calls_p6_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p6_rsid_normalized_idx;


--
-- Name: sample_variant_calls_p7_master_variant_id_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_master_variant ATTACH PARTITION public.sample_variant_calls_p7_master_variant_id_idx;


--
-- Name: sample_variant_calls_p7_master_variant_id_idx1; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_fk_public_sample_variant_calls_master_variant_id ATTACH PARTITION public.sample_variant_calls_p7_master_variant_id_idx1;


--
-- Name: sample_variant_calls_p7_pkey; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.sample_variant_calls_pkey ATTACH PARTITION public.sample_variant_calls_p7_pkey;


--
-- Name: sample_variant_calls_p7_rsid_normalized_idx; Type: INDEX ATTACH; Schema: public; Owner: -
--

ALTER INDEX public.idx_svc_rsid_norm ATTACH PARTITION public.sample_variant_calls_p7_rsid_normalized_idx;


--
-- Name: change_log change_log_release_lookup; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER change_log_release_lookup BEFORE INSERT OR UPDATE ON cpic.change_log FOR EACH ROW EXECUTE FUNCTION cpic.change_log_lookup_release();


--
-- Name: allele version_allele; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_allele BEFORE UPDATE ON cpic.allele FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: allele_definition version_allele_definition; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_allele_definition BEFORE UPDATE ON cpic.allele_definition FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: allele_frequency version_allele_frequency; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_allele_frequency BEFORE UPDATE ON cpic.allele_frequency FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: allele_location_value version_allele_location_value; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_allele_location_value BEFORE UPDATE ON cpic.allele_location_value FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: change_log version_change_log; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_change_log BEFORE UPDATE ON cpic.change_log FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: drug version_drug; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_drug BEFORE UPDATE ON cpic.drug FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: file_note version_file_note; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_file_note BEFORE UPDATE ON cpic.file_note FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: gene version_gene; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_gene BEFORE UPDATE ON cpic.gene FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: gene_result version_gene_result; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_gene_result BEFORE UPDATE ON cpic.gene_result FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: guideline version_guideline; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_guideline BEFORE UPDATE ON cpic.guideline FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: pair version_pair; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_pair BEFORE UPDATE ON cpic.pair FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: population version_population; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_population BEFORE UPDATE ON cpic.population FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: publication version_publication; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_publication BEFORE UPDATE ON cpic.publication FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: publication_supplement version_publication_supplement; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_publication_supplement BEFORE UPDATE ON cpic.publication_supplement FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: recommendation version_recommendation; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_recommendation BEFORE UPDATE ON cpic.recommendation FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: sequence_location version_sequence_location; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_sequence_location BEFORE UPDATE ON cpic.sequence_location FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: term version_term; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_term BEFORE UPDATE ON cpic.term FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: test_alert version_test_alert; Type: TRIGGER; Schema: cpic; Owner: -
--

CREATE TRIGGER version_test_alert BEFORE UPDATE ON cpic.test_alert FOR EACH ROW EXECUTE FUNCTION cpic.increment_version();


--
-- Name: clinical_audit_logs clinical_audit_hash_trigger; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_audit_hash_trigger BEFORE INSERT ON public.clinical_audit_logs FOR EACH ROW EXECUTE FUNCTION public.set_audit_entry_hash();


--
-- Name: clinical_audit_logs clinical_audit_logs_block_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_audit_logs_block_truncate BEFORE TRUNCATE ON public.clinical_audit_logs FOR EACH STATEMENT EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_audit_logs clinical_audit_logs_block_update_delete; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_audit_logs_block_update_delete BEFORE DELETE OR UPDATE ON public.clinical_audit_logs FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_cds_decisions clinical_cds_decisions_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_cds_decisions_block_mutation BEFORE DELETE OR UPDATE ON public.clinical_cds_decisions FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_cds_decisions clinical_cds_decisions_block_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_cds_decisions_block_truncate BEFORE TRUNCATE ON public.clinical_cds_decisions FOR EACH STATEMENT EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_cds_evaluations clinical_cds_evaluations_immutable_trg; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_cds_evaluations_immutable_trg BEFORE DELETE OR UPDATE ON public.clinical_cds_evaluations FOR EACH ROW EXECUTE FUNCTION public.enforce_cds_evaluation_immutability();


--
-- Name: clinical_reports clinical_reports_immutable_final_trg; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER clinical_reports_immutable_final_trg BEFORE DELETE OR UPDATE ON public.clinical_reports FOR EACH ROW EXECUTE FUNCTION public.enforce_clinical_reports_integrity();


--
-- Name: patient_consents patient_consents_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER patient_consents_block_mutation BEFORE DELETE OR UPDATE ON public.patient_consents FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: patient_consents patient_consents_block_truncate; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER patient_consents_block_truncate BEFORE TRUNCATE ON public.patient_consents FOR EACH STATEMENT EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: ai_resolution_audit trg_ai_resolution_audit_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_ai_resolution_audit_block_mutation BEFORE DELETE OR UPDATE ON public.ai_resolution_audit FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: audit_chain_anchors trg_audit_chain_anchors_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_audit_chain_anchors_block_mutation BEFORE DELETE OR UPDATE ON public.audit_chain_anchors FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: cds_hooks_log trg_cds_hooks_log_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_cds_hooks_log_block_mutation BEFORE DELETE OR UPDATE ON public.cds_hooks_log FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_lab_results trg_clinical_lab_results_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_lab_results_row_version BEFORE UPDATE ON public.clinical_lab_results FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: clinical_medication_list trg_clinical_medication_list_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_medication_list_row_version BEFORE UPDATE ON public.clinical_medication_list FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: clinical_patients trg_clinical_patients_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_patients_row_version BEFORE UPDATE ON public.clinical_patients FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: clinical_protocol_selections trg_clinical_protocol_selections_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_protocol_selections_row_version BEFORE UPDATE ON public.clinical_protocol_selections FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: clinical_report_versions trg_clinical_report_versions_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_report_versions_block_mutation BEFORE DELETE OR UPDATE ON public.clinical_report_versions FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: clinical_reports trg_clinical_reports_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_clinical_reports_row_version BEFORE UPDATE ON public.clinical_reports FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: drug_gene_curation_audit trg_drug_gene_curation_audit_block_mutation; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_drug_gene_curation_audit_block_mutation BEFORE DELETE OR UPDATE ON public.drug_gene_curation_audit FOR EACH ROW EXECUTE FUNCTION public.block_append_only_mutation();


--
-- Name: knowledge_release_genes trg_knowledge_release_genes_immutable_active; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_knowledge_release_genes_immutable_active BEFORE INSERT OR DELETE OR UPDATE ON public.knowledge_release_genes FOR EACH ROW EXECUTE FUNCTION public.block_active_release_gene_membership_change();


--
-- Name: patient_pgx_profiles trg_patient_pgx_profiles_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_patient_pgx_profiles_row_version BEFORE UPDATE ON public.patient_pgx_profiles FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: patient_vitals_measurements trg_patient_vitals_measurements_row_version; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_patient_vitals_measurements_row_version BEFORE UPDATE ON public.patient_vitals_measurements FOR EACH ROW EXECUTE FUNCTION public.increment_row_version();


--
-- Name: users trg_validate_users_allowed_modules; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER trg_validate_users_allowed_modules BEFORE INSERT OR UPDATE OF allowed_modules, role ON public.users FOR EACH ROW EXECUTE FUNCTION public.validate_users_allowed_modules();


--
-- Name: allele allele_definitionid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele
    ADD CONSTRAINT allele_definitionid_fkey FOREIGN KEY (definitionid) REFERENCES cpic.allele_definition(id);


--
-- Name: allele_definition allele_definitions_for_gene; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_definition
    ADD CONSTRAINT allele_definitions_for_gene FOREIGN KEY (genesymbol) REFERENCES cpic.gene(symbol);


--
-- Name: allele_frequency allele_frequency_alleleid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_frequency
    ADD CONSTRAINT allele_frequency_alleleid_fkey FOREIGN KEY (alleleid) REFERENCES cpic.allele(id);


--
-- Name: allele_frequency allele_frequency_population_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_frequency
    ADD CONSTRAINT allele_frequency_population_fkey FOREIGN KEY (population) REFERENCES cpic.population(id);


--
-- Name: allele allele_genesymbol_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele
    ADD CONSTRAINT allele_genesymbol_fkey FOREIGN KEY (genesymbol) REFERENCES cpic.gene(symbol);


--
-- Name: allele_location_value allele_location_value_alleledefinitionid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_location_value
    ADD CONSTRAINT allele_location_value_alleledefinitionid_fkey FOREIGN KEY (alleledefinitionid) REFERENCES cpic.allele_definition(id);


--
-- Name: allele_location_value allele_location_value_locationid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.allele_location_value
    ADD CONSTRAINT allele_location_value_locationid_fkey FOREIGN KEY (locationid) REFERENCES cpic.sequence_location(id);


--
-- Name: file_artifact_history file_artifact_history_fileid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.file_artifact_history
    ADD CONSTRAINT file_artifact_history_fileid_fkey FOREIGN KEY (fileid) REFERENCES cpic.file_artifact(id);


--
-- Name: gene_result_diplotype gene_result_diplotype_functionphenotypeid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result_diplotype
    ADD CONSTRAINT gene_result_diplotype_functionphenotypeid_fkey FOREIGN KEY (functionphenotypeid) REFERENCES cpic.gene_result_lookup(id);


--
-- Name: gene_result gene_result_genesymbol_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result
    ADD CONSTRAINT gene_result_genesymbol_fkey FOREIGN KEY (genesymbol) REFERENCES cpic.gene(symbol);


--
-- Name: gene_result_lookup gene_result_lookup_phenotypeid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.gene_result_lookup
    ADD CONSTRAINT gene_result_lookup_phenotypeid_fkey FOREIGN KEY (phenotypeid) REFERENCES cpic.gene_result(id);


--
-- Name: drug guideline_for_drug; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.drug
    ADD CONSTRAINT guideline_for_drug FOREIGN KEY (guidelineid) REFERENCES cpic.guideline(id);


--
-- Name: pair pair_drugid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.pair
    ADD CONSTRAINT pair_drugid_fkey FOREIGN KEY (drugid) REFERENCES cpic.drug(drugid);


--
-- Name: pair pair_genesymbol_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.pair
    ADD CONSTRAINT pair_genesymbol_fkey FOREIGN KEY (genesymbol) REFERENCES cpic.gene(symbol);


--
-- Name: pair pair_guidelineid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.pair
    ADD CONSTRAINT pair_guidelineid_fkey FOREIGN KEY (guidelineid) REFERENCES cpic.guideline(id);


--
-- Name: population population_publicationid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.population
    ADD CONSTRAINT population_publicationid_fkey FOREIGN KEY (publicationid) REFERENCES cpic.publication(id);


--
-- Name: publication publication_guidelineid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication
    ADD CONSTRAINT publication_guidelineid_fkey FOREIGN KEY (guidelineid) REFERENCES cpic.guideline(id);


--
-- Name: publication_supplement publication_supplement_publicationid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.publication_supplement
    ADD CONSTRAINT publication_supplement_publicationid_fkey FOREIGN KEY (publicationid) REFERENCES cpic.publication(id);


--
-- Name: recommendation recommendation_drugid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.recommendation
    ADD CONSTRAINT recommendation_drugid_fkey FOREIGN KEY (drugid) REFERENCES cpic.drug(drugid);


--
-- Name: recommendation recommendation_guidelineid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.recommendation
    ADD CONSTRAINT recommendation_guidelineid_fkey FOREIGN KEY (guidelineid) REFERENCES cpic.guideline(id);


--
-- Name: sequence_location sequence_location_genesymbol_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.sequence_location
    ADD CONSTRAINT sequence_location_genesymbol_fkey FOREIGN KEY (genesymbol) REFERENCES cpic.gene(symbol);


--
-- Name: test_alert test_alert_drugid_fkey; Type: FK CONSTRAINT; Schema: cpic; Owner: -
--

ALTER TABLE ONLY cpic.test_alert
    ADD CONSTRAINT test_alert_drugid_fkey FOREIGN KEY (drugid) REFERENCES cpic.drug(drugid);


--
-- Name: ai_resolution_audit ai_resolution_audit_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_resolution_audit
    ADD CONSTRAINT ai_resolution_audit_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: ai_resolution_audit ai_resolution_audit_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ai_resolution_audit
    ADD CONSTRAINT ai_resolution_audit_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: allele_variant_map allele_variant_map_allele_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allele_variant_map
    ADD CONSTRAINT allele_variant_map_allele_id_fkey FOREIGN KEY (allele_id) REFERENCES public.master_alleles(id) ON DELETE CASCADE;


--
-- Name: allele_variant_map allele_variant_map_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.allele_variant_map
    ADD CONSTRAINT allele_variant_map_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.master_variants(id) ON DELETE CASCADE;


--
-- Name: assay_panel_variants assay_panel_variants_panel_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panel_variants
    ADD CONSTRAINT assay_panel_variants_panel_id_fkey FOREIGN KEY (panel_id) REFERENCES public.assay_panels(id) ON DELETE CASCADE;


--
-- Name: assay_panel_variants assay_panel_variants_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panel_variants
    ADD CONSTRAINT assay_panel_variants_variant_id_fkey FOREIGN KEY (variant_id) REFERENCES public.master_variants(id) ON DELETE CASCADE;


--
-- Name: assay_panels assay_panels_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.assay_panels
    ADD CONSTRAINT assay_panels_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: audit_chain_anchors audit_chain_anchors_anchored_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_chain_anchors
    ADD CONSTRAINT audit_chain_anchors_anchored_by_user_id_fkey FOREIGN KEY (anchored_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: audit_chain_anchors audit_chain_anchors_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_chain_anchors
    ADD CONSTRAINT audit_chain_anchors_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: canonical_drug_specialties canonical_drug_specialties_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drug_specialties
    ADD CONSTRAINT canonical_drug_specialties_canonical_drug_id_fkey FOREIGN KEY (canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE CASCADE;


--
-- Name: canonical_drug_specialties canonical_drug_specialties_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drug_specialties
    ADD CONSTRAINT canonical_drug_specialties_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: canonical_drug_specialties canonical_drug_specialties_specialty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drug_specialties
    ADD CONSTRAINT canonical_drug_specialties_specialty_id_fkey FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id) ON DELETE RESTRICT;


--
-- Name: canonical_drugs canonical_drugs_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.canonical_drugs
    ADD CONSTRAINT canonical_drugs_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_decisions clinical_cds_decisions_evaluation_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions
    ADD CONSTRAINT clinical_cds_decisions_evaluation_id_fkey FOREIGN KEY (evaluation_id) REFERENCES public.clinical_cds_evaluations(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_decisions clinical_cds_decisions_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions
    ADD CONSTRAINT clinical_cds_decisions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_decisions clinical_cds_decisions_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions
    ADD CONSTRAINT clinical_cds_decisions_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_cds_decisions clinical_cds_decisions_signed_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_decisions
    ADD CONSTRAINT clinical_cds_decisions_signed_by_user_id_fkey FOREIGN KEY (signed_by_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_evaluations clinical_cds_evaluations_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations
    ADD CONSTRAINT clinical_cds_evaluations_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_cds_evaluations clinical_cds_evaluations_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations
    ADD CONSTRAINT clinical_cds_evaluations_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: clinical_consult_reports clinical_consult_reports_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_consult_reports
    ADD CONSTRAINT clinical_consult_reports_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_lab_config clinical_lab_config_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_config
    ADD CONSTRAINT clinical_lab_config_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE CASCADE;


--
-- Name: clinical_lab_results clinical_lab_results_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results
    ADD CONSTRAINT clinical_lab_results_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_medication_list clinical_medication_list_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_medication_list
    ADD CONSTRAINT clinical_medication_list_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_protocol_selections clinical_protocol_selections_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections
    ADD CONSTRAINT clinical_protocol_selections_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: clinical_report_shares clinical_report_shares_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_shares
    ADD CONSTRAINT clinical_report_shares_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.clinical_reports(id) ON DELETE CASCADE;


--
-- Name: clinical_report_versions clinical_report_versions_report_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_versions
    ADD CONSTRAINT clinical_report_versions_report_id_fkey FOREIGN KEY (report_id) REFERENCES public.clinical_reports(id) ON DELETE CASCADE;


--
-- Name: clinical_reports clinical_reports_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_reports
    ADD CONSTRAINT clinical_reports_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: clinical_reports clinical_reports_signed_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_reports
    ADD CONSTRAINT clinical_reports_signed_by_user_id_fkey FOREIGN KEY (signed_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: drug_aliases drug_aliases_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_aliases
    ADD CONSTRAINT drug_aliases_canonical_drug_id_fkey FOREIGN KEY (canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE CASCADE;


--
-- Name: drug_components drug_components_component_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_components
    ADD CONSTRAINT drug_components_component_drug_id_fkey FOREIGN KEY (component_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE RESTRICT;


--
-- Name: drug_components drug_components_parent_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.drug_components
    ADD CONSTRAINT drug_components_parent_drug_id_fkey FOREIGN KEY (parent_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE CASCADE;


--
-- Name: file_uploads file_uploads_uploaded_by_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.file_uploads
    ADD CONSTRAINT file_uploads_uploaded_by_fkey FOREIGN KEY (uploaded_by) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: audit_chain_anchors fk_audit_chain_anchors_last_audit; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_chain_anchors
    ADD CONSTRAINT fk_audit_chain_anchors_last_audit FOREIGN KEY (last_audit_id) REFERENCES public.clinical_audit_logs(id) ON DELETE RESTRICT;


--
-- Name: cds_hooks_log fk_cds_hooks_log_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cds_hooks_log
    ADD CONSTRAINT fk_cds_hooks_log_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_audit_logs fk_clinical_audit_logs_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_audit_logs
    ADD CONSTRAINT fk_clinical_audit_logs_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_evaluations fk_clinical_cds_evaluations_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations
    ADD CONSTRAINT fk_clinical_cds_evaluations_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_cds_evaluations fk_clinical_cds_evaluations_specialty_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_cds_evaluations
    ADD CONSTRAINT fk_clinical_cds_evaluations_specialty_id FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: clinical_consult_reports fk_clinical_consult_reports_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_consult_reports
    ADD CONSTRAINT fk_clinical_consult_reports_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_lab_results fk_clinical_lab_results_canonical_test_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results
    ADD CONSTRAINT fk_clinical_lab_results_canonical_test_id FOREIGN KEY (canonical_test_id) REFERENCES public.master_diagnostic_tests(id) ON DELETE SET NULL;


--
-- Name: clinical_lab_results fk_clinical_lab_results_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results
    ADD CONSTRAINT fk_clinical_lab_results_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_lab_results fk_clinical_lab_results_specialty_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_lab_results
    ADD CONSTRAINT fk_clinical_lab_results_specialty_id FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: clinical_medication_list fk_clinical_medication_list_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_medication_list
    ADD CONSTRAINT fk_clinical_medication_list_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_patients fk_clinical_patients_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_patients
    ADD CONSTRAINT fk_clinical_patients_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_patients fk_clinical_patients_specialty_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_patients
    ADD CONSTRAINT fk_clinical_patients_specialty_id FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: clinical_protocol_selections fk_clinical_protocol_selections_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections
    ADD CONSTRAINT fk_clinical_protocol_selections_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_protocol_selections fk_clinical_protocol_selections_specialty_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_protocol_selections
    ADD CONSTRAINT fk_clinical_protocol_selections_specialty_id FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: clinical_report_shares fk_clinical_report_shares_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_shares
    ADD CONSTRAINT fk_clinical_report_shares_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_report_versions fk_clinical_report_versions_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_report_versions
    ADD CONSTRAINT fk_clinical_report_versions_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_reports fk_clinical_reports_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_reports
    ADD CONSTRAINT fk_clinical_reports_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: clinical_reports fk_clinical_reports_patient_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinical_reports
    ADD CONSTRAINT fk_clinical_reports_patient_id FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE SET NULL;


--
-- Name: clinpgx_summary_ann_alleles fk_clinpgx_saa_summary_ann; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_alleles
    ADD CONSTRAINT fk_clinpgx_saa_summary_ann FOREIGN KEY (summary_annotation_id) REFERENCES public.clinpgx_summary_annotations(summary_annotation_id) ON DELETE CASCADE;


--
-- Name: clinpgx_summary_ann_evidence fk_clinpgx_sae_summary_ann; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_evidence
    ADD CONSTRAINT fk_clinpgx_sae_summary_ann FOREIGN KEY (summary_annotation_id) REFERENCES public.clinpgx_summary_annotations(summary_annotation_id) ON DELETE CASCADE;


--
-- Name: clinpgx_summary_ann_history fk_clinpgx_sah_summary_ann; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.clinpgx_summary_ann_history
    ADD CONSTRAINT fk_clinpgx_sah_summary_ann FOREIGN KEY (summary_annotation_id) REFERENCES public.clinpgx_summary_annotations(summary_annotation_id) ON DELETE CASCADE;


--
-- Name: file_uploads fk_file_uploads_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.file_uploads
    ADD CONSTRAINT fk_file_uploads_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: master_pgx_rules fk_master_pgx_rules_gene; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_pgx_rules
    ADD CONSTRAINT fk_master_pgx_rules_gene FOREIGN KEY (gene_symbol) REFERENCES public.master_genes(symbol) ON UPDATE CASCADE;


--
-- Name: patient_registrations fk_patient_registrations_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_registrations
    ADD CONSTRAINT fk_patient_registrations_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: sample_genotype_calls fk_sample_genotype_calls_sample_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_calls
    ADD CONSTRAINT fk_sample_genotype_calls_sample_code FOREIGN KEY (sample_id) REFERENCES public.samples(sample_code);


--
-- Name: sample_genotype_plus_minus fk_sample_genotype_plus_minus_sample_code; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sample_genotype_plus_minus
    ADD CONSTRAINT fk_sample_genotype_plus_minus_sample_code FOREIGN KEY (sample_id) REFERENCES public.samples(sample_code);


--
-- Name: user_refresh_tokens fk_user_refresh_tokens_replaced_by; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_refresh_tokens
    ADD CONSTRAINT fk_user_refresh_tokens_replaced_by FOREIGN KEY (replaced_by_id) REFERENCES public.user_refresh_tokens(id) ON DELETE SET NULL;


--
-- Name: users fk_users_organization_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT fk_users_organization_id FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: gene_assay_limitations gene_assay_limitations_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_assay_limitations
    ADD CONSTRAINT gene_assay_limitations_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: gene_phenotype_map gene_phenotype_map_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.gene_phenotype_map
    ADD CONSTRAINT gene_phenotype_map_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: knowledge_release_genes knowledge_release_genes_gene_symbol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_release_genes
    ADD CONSTRAINT knowledge_release_genes_gene_symbol_fkey FOREIGN KEY (gene_symbol) REFERENCES public.master_genes(symbol) ON DELETE RESTRICT;


--
-- Name: knowledge_release_genes knowledge_release_genes_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_release_genes
    ADD CONSTRAINT knowledge_release_genes_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: knowledge_releases knowledge_releases_prepared_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases
    ADD CONSTRAINT knowledge_releases_prepared_by_user_id_fkey FOREIGN KEY (prepared_by_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: knowledge_releases knowledge_releases_retired_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases
    ADD CONSTRAINT knowledge_releases_retired_by_user_id_fkey FOREIGN KEY (retired_by_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: knowledge_releases knowledge_releases_validated_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.knowledge_releases
    ADD CONSTRAINT knowledge_releases_validated_by_user_id_fkey FOREIGN KEY (validated_by_user_id) REFERENCES public.users(id) ON DELETE RESTRICT;


--
-- Name: master_allele_aliases master_allele_aliases_allele_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_allele_aliases
    ADD CONSTRAINT master_allele_aliases_allele_id_fkey FOREIGN KEY (allele_id) REFERENCES public.master_alleles(id) ON DELETE CASCADE;


--
-- Name: master_alleles master_alleles_gene_symbol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_alleles
    ADD CONSTRAINT master_alleles_gene_symbol_fkey FOREIGN KEY (gene_symbol) REFERENCES public.master_genes(symbol);


--
-- Name: master_alleles master_alleles_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_alleles
    ADD CONSTRAINT master_alleles_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_diagnostic_reference_ranges master_diagnostic_reference_ranges_test_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_reference_ranges
    ADD CONSTRAINT master_diagnostic_reference_ranges_test_id_fkey FOREIGN KEY (test_id) REFERENCES public.master_diagnostic_tests(id) ON DELETE CASCADE;


--
-- Name: master_diagnostic_test_aliases master_diagnostic_test_aliases_canonical_test_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_test_aliases
    ADD CONSTRAINT master_diagnostic_test_aliases_canonical_test_id_fkey FOREIGN KEY (canonical_test_id) REFERENCES public.master_diagnostic_tests(id) ON DELETE RESTRICT;


--
-- Name: master_diagnostic_test_aliases master_diagnostic_test_aliases_legacy_specialty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_test_aliases
    ADD CONSTRAINT master_diagnostic_test_aliases_legacy_specialty_id_fkey FOREIGN KEY (legacy_specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: master_diagnostic_tests master_diagnostic_tests_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_tests
    ADD CONSTRAINT master_diagnostic_tests_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_diagnostic_tests master_diagnostic_tests_specialty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_diagnostic_tests
    ADD CONSTRAINT master_diagnostic_tests_specialty_id_fkey FOREIGN KEY (specialty_id) REFERENCES public.master_specialties(id);


--
-- Name: master_drug_interactions master_drug_interactions_drug_a_canonical_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_drug_interactions
    ADD CONSTRAINT master_drug_interactions_drug_a_canonical_id_fkey FOREIGN KEY (drug_a_canonical_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: master_drug_interactions master_drug_interactions_drug_b_canonical_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_drug_interactions
    ADD CONSTRAINT master_drug_interactions_drug_b_canonical_id_fkey FOREIGN KEY (drug_b_canonical_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: master_drug_interactions master_drug_interactions_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_drug_interactions
    ADD CONSTRAINT master_drug_interactions_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_genes master_genes_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_genes
    ADD CONSTRAINT master_genes_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_pgx_rules master_pgx_rules_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_pgx_rules
    ADD CONSTRAINT master_pgx_rules_canonical_drug_id_fkey FOREIGN KEY (canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: master_pgx_rules master_pgx_rules_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_pgx_rules
    ADD CONSTRAINT master_pgx_rules_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_phenoconversion_rules master_phenoconversion_rules_perpetrator_canonical_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_phenoconversion_rules
    ADD CONSTRAINT master_phenoconversion_rules_perpetrator_canonical_id_fkey FOREIGN KEY (perpetrator_canonical_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: master_phenoconversion_rules master_phenoconversion_rules_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_phenoconversion_rules
    ADD CONSTRAINT master_phenoconversion_rules_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: master_specialties master_specialties_canonical_specialty_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_specialties
    ADD CONSTRAINT master_specialties_canonical_specialty_id_fkey FOREIGN KEY (canonical_specialty_id) REFERENCES public.master_specialties(id) ON DELETE SET NULL;


--
-- Name: master_variants master_variants_gene_symbol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_variants
    ADD CONSTRAINT master_variants_gene_symbol_fkey FOREIGN KEY (gene_symbol) REFERENCES public.master_genes(symbol) ON DELETE RESTRICT;


--
-- Name: master_variants master_variants_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.master_variants
    ADD CONSTRAINT master_variants_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: patient_consents patient_consents_actor_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_consents
    ADD CONSTRAINT patient_consents_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: patient_consents patient_consents_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_consents
    ADD CONSTRAINT patient_consents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: patient_consents patient_consents_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_consents
    ADD CONSTRAINT patient_consents_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: patient_data_requests patient_data_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_data_requests
    ADD CONSTRAINT patient_data_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: patient_data_requests patient_data_requests_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_data_requests
    ADD CONSTRAINT patient_data_requests_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: patient_data_requests patient_data_requests_requested_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_data_requests
    ADD CONSTRAINT patient_data_requests_requested_by_user_id_fkey FOREIGN KEY (requested_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: patient_pgx_profiles patient_pgx_profiles_gene_symbol_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles
    ADD CONSTRAINT patient_pgx_profiles_gene_symbol_fkey FOREIGN KEY (gene_symbol) REFERENCES public.master_genes(symbol) ON DELETE RESTRICT;


--
-- Name: patient_pgx_profiles patient_pgx_profiles_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles
    ADD CONSTRAINT patient_pgx_profiles_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: patient_pgx_profiles patient_pgx_profiles_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles
    ADD CONSTRAINT patient_pgx_profiles_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: patient_pgx_profiles patient_pgx_profiles_sample_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_pgx_profiles
    ADD CONSTRAINT patient_pgx_profiles_sample_id_fkey FOREIGN KEY (sample_id) REFERENCES public.samples(id) ON DELETE SET NULL;


--
-- Name: patient_registrations patient_registrations_clinical_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_registrations
    ADD CONSTRAINT patient_registrations_clinical_patient_id_fkey FOREIGN KEY (clinical_patient_id) REFERENCES public.clinical_patients(id) ON DELETE SET NULL;


--
-- Name: patient_registrations patient_registrations_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_registrations
    ADD CONSTRAINT patient_registrations_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: patient_vitals_measurements patient_vitals_measurements_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_vitals_measurements
    ADD CONSTRAINT patient_vitals_measurements_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: patient_vitals_measurements patient_vitals_measurements_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.patient_vitals_measurements
    ADD CONSTRAINT patient_vitals_measurements_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE CASCADE;


--
-- Name: pgx_annotations pgx_annotations_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_annotations
    ADD CONSTRAINT pgx_annotations_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: pgx_drug_monographs pgx_drug_monographs_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_drug_monographs
    ADD CONSTRAINT pgx_drug_monographs_canonical_drug_id_fkey FOREIGN KEY (canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: pgx_drug_monographs pgx_drug_monographs_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_drug_monographs
    ADD CONSTRAINT pgx_drug_monographs_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: pgx_file_mappings pgx_file_mappings_confirmed_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_file_mappings
    ADD CONSTRAINT pgx_file_mappings_confirmed_by_user_id_fkey FOREIGN KEY (confirmed_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: pgx_file_mappings pgx_file_mappings_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_file_mappings
    ADD CONSTRAINT pgx_file_mappings_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: pgx_file_mappings pgx_file_mappings_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.pgx_file_mappings
    ADD CONSTRAINT pgx_file_mappings_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: phenotype_aliases phenotype_aliases_release_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.phenotype_aliases
    ADD CONSTRAINT phenotype_aliases_release_id_fkey FOREIGN KEY (release_id) REFERENCES public.knowledge_releases(id) ON DELETE RESTRICT;


--
-- Name: product_link_review product_link_review_candidate_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_link_review
    ADD CONSTRAINT product_link_review_candidate_canonical_drug_id_fkey FOREIGN KEY (candidate_canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE CASCADE;


--
-- Name: product_link_review product_link_review_product_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.product_link_review
    ADD CONSTRAINT product_link_review_product_id_fkey FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE CASCADE;


--
-- Name: products products_canonical_drug_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.products
    ADD CONSTRAINT products_canonical_drug_id_fkey FOREIGN KEY (canonical_drug_id) REFERENCES public.canonical_drugs(id) ON DELETE SET NULL;


--
-- Name: reference_citations reference_citations_license_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.reference_citations
    ADD CONSTRAINT reference_citations_license_id_fkey FOREIGN KEY (license_id) REFERENCES public.data_source_licenses(id) ON DELETE RESTRICT;


--
-- Name: sample_variant_calls sample_variant_calls_master_variant_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.sample_variant_calls
    ADD CONSTRAINT sample_variant_calls_master_variant_id_fkey FOREIGN KEY (master_variant_id) REFERENCES public.master_variants(id) ON DELETE SET NULL;


--
-- Name: sample_variant_calls sample_variant_calls_sample_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE public.sample_variant_calls
    ADD CONSTRAINT sample_variant_calls_sample_id_fkey FOREIGN KEY (sample_id) REFERENCES public.samples(id) ON DELETE CASCADE;


--
-- Name: samples samples_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT samples_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: samples samples_patient_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT samples_patient_id_fkey FOREIGN KEY (patient_id) REFERENCES public.clinical_patients(id) ON DELETE SET NULL;


--
-- Name: samples samples_uploaded_by_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.samples
    ADD CONSTRAINT samples_uploaded_by_user_id_fkey FOREIGN KEY (uploaded_by_user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: support_tickets support_tickets_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: support_tickets support_tickets_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.support_tickets
    ADD CONSTRAINT support_tickets_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE SET NULL;


--
-- Name: user_refresh_tokens user_refresh_tokens_organization_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_refresh_tokens
    ADD CONSTRAINT user_refresh_tokens_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES public.organizations(id) ON DELETE RESTRICT;


--
-- Name: user_refresh_tokens user_refresh_tokens_user_id_fkey; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.user_refresh_tokens
    ADD CONSTRAINT user_refresh_tokens_user_id_fkey FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: ai_resolution_audit; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.ai_resolution_audit ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_chain_anchors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_chain_anchors ENABLE ROW LEVEL SECURITY;

--
-- Name: cds_hooks_log; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.cds_hooks_log ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_audit_logs; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_audit_logs ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_cds_decisions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_cds_decisions ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_cds_evaluations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_cds_evaluations ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_consult_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_consult_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_lab_config; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_lab_config ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_lab_config clinical_lab_config_tenant_iso; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY clinical_lab_config_tenant_iso ON public.clinical_lab_config USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_lab_results; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_lab_results ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_medication_list; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_medication_list ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_patients; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_patients ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_protocol_selections; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_protocol_selections ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_report_shares; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_report_shares ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_report_versions; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_report_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: clinical_reports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.clinical_reports ENABLE ROW LEVEL SECURITY;

--
-- Name: file_uploads; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.file_uploads ENABLE ROW LEVEL SECURITY;

--
-- Name: ai_resolution_audit p_tenant_isolation_ai_resolution_audit; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_ai_resolution_audit ON public.ai_resolution_audit USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: audit_chain_anchors p_tenant_isolation_audit_chain_anchors; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_audit_chain_anchors ON public.audit_chain_anchors USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: cds_hooks_log p_tenant_isolation_cds_hooks_log; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_cds_hooks_log ON public.cds_hooks_log USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_audit_logs p_tenant_isolation_clinical_audit_logs; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_audit_logs ON public.clinical_audit_logs USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_cds_decisions p_tenant_isolation_clinical_cds_decisions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_cds_decisions ON public.clinical_cds_decisions USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_cds_evaluations p_tenant_isolation_clinical_cds_evaluations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_cds_evaluations ON public.clinical_cds_evaluations USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_consult_reports p_tenant_isolation_clinical_consult_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_consult_reports ON public.clinical_consult_reports USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_lab_results p_tenant_isolation_clinical_lab_results; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_lab_results ON public.clinical_lab_results USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_medication_list p_tenant_isolation_clinical_medication_list; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_medication_list ON public.clinical_medication_list USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_patients p_tenant_isolation_clinical_patients; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_patients ON public.clinical_patients USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_protocol_selections p_tenant_isolation_clinical_protocol_selections; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_protocol_selections ON public.clinical_protocol_selections USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_report_shares p_tenant_isolation_clinical_report_shares; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_report_shares ON public.clinical_report_shares USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_report_versions p_tenant_isolation_clinical_report_versions; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_report_versions ON public.clinical_report_versions USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: clinical_reports p_tenant_isolation_clinical_reports; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_clinical_reports ON public.clinical_reports USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: file_uploads p_tenant_isolation_file_uploads; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_file_uploads ON public.file_uploads USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_consents p_tenant_isolation_patient_consents; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_patient_consents ON public.patient_consents USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_data_requests p_tenant_isolation_patient_data_requests; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_patient_data_requests ON public.patient_data_requests USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_pgx_profiles p_tenant_isolation_patient_pgx_profiles; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_patient_pgx_profiles ON public.patient_pgx_profiles USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_registrations p_tenant_isolation_patient_registrations; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_patient_registrations ON public.patient_registrations USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_vitals_measurements p_tenant_isolation_patient_vitals_measurements; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_patient_vitals_measurements ON public.patient_vitals_measurements USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: pgx_file_mappings p_tenant_isolation_pgx_file_mappings; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_pgx_file_mappings ON public.pgx_file_mappings USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: samples p_tenant_isolation_samples; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_samples ON public.samples USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: support_tickets p_tenant_isolation_support_tickets; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_support_tickets ON public.support_tickets USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: user_refresh_tokens p_tenant_isolation_user_refresh_tokens; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_user_refresh_tokens ON public.user_refresh_tokens USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: users p_tenant_isolation_users; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY p_tenant_isolation_users ON public.users USING (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text)))) WITH CHECK (((NULLIF(current_setting('app.current_org_id'::text, true), ''::text) IS NOT NULL) AND (organization_id = NULLIF(current_setting('app.current_org_id'::text, true), ''::text))));


--
-- Name: patient_consents; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_consents ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_data_requests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_data_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_pgx_profiles; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_pgx_profiles ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_registrations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_registrations ENABLE ROW LEVEL SECURITY;

--
-- Name: patient_vitals_measurements; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.patient_vitals_measurements ENABLE ROW LEVEL SECURITY;

--
-- Name: pgx_file_mappings; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.pgx_file_mappings ENABLE ROW LEVEL SECURITY;

--
-- Name: samples; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.samples ENABLE ROW LEVEL SECURITY;

--
-- Name: support_tickets; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

--
-- Name: user_refresh_tokens; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.user_refresh_tokens ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--


