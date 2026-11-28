\set ON_ERROR_STOP on
BEGIN;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
REVOKE CONNECT, TEMPORARY ON DATABASE smart_support FROM PUBLIC;
CREATE SCHEMA extensions;
CREATE EXTENSION vector WITH SCHEMA extensions;
CREATE EXTENSION pgcrypto WITH SCHEMA extensions;
CREATE SCHEMA smart_desk;
CREATE TABLE smart_desk.orders (
  order_number text PRIMARY KEY,
  customer_name text NOT NULL,
  customer_email text NOT NULL,
  product text NOT NULL,
  purchase_date date NOT NULL,
  amount_eur numeric(12,2) NOT NULL CHECK (amount_eur >= 0),
  delivery_status text NOT NULL
);
CREATE TABLE smart_desk.staff (
  user_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL,
  password_hash text NOT NULL,
  enabled boolean NOT NULL DEFAULT true
);
CREATE UNIQUE INDEX staff_email_ci ON smart_desk.staff (lower(email));
CREATE TABLE smart_desk.staff_sessions (
  token_digest bytea PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES smart_desk.staff(user_id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE TABLE smart_desk.agent_memory (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL,
  message jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX agent_memory_by_session ON smart_desk.agent_memory(session_id,id);
CREATE TABLE smart_desk.kb_documents (
  id integer PRIMARY KEY,
  section text NOT NULL,
  content text NOT NULL,
  source text NOT NULL,
  embedding extensions.vector(768) NOT NULL
);
COMMIT;
