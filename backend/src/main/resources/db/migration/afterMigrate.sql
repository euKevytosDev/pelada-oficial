-- O schema public do Supabase tem API própria: sem RLS, a tabela de controle ficaria legível por ela.
ALTER TABLE flyway_schema_history ENABLE ROW LEVEL SECURITY;
