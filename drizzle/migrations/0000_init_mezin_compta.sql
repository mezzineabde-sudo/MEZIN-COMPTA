
-- ============ Companies ============
CREATE TABLE public.companies (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT auth.uid(),
  name text NOT NULL,
  legal_form text,
  ice text,
  tax_id text,
  rc text,
  cnss text,
  activity text,
  address text,
  city text,
  vat_period text NOT NULL DEFAULT 'monthly' CHECK (vat_period IN ('monthly','quarterly')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX companies_owner_idx ON public.companies (owner_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.companies TO authenticated;
GRANT ALL ON public.companies TO service_role;
ALTER TABLE public.companies ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Owners read companies" ON public.companies FOR SELECT TO authenticated USING (owner_id = (select auth.uid()));
CREATE POLICY "Owners create companies" ON public.companies FOR INSERT TO authenticated WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners update companies" ON public.companies FOR UPDATE TO authenticated USING (owner_id = (select auth.uid())) WITH CHECK (owner_id = (select auth.uid()));
CREATE POLICY "Owners delete companies" ON public.companies FOR DELETE TO authenticated USING (owner_id = (select auth.uid()));

-- ============ CGNC reference ============
CREATE TABLE public.cgnc_accounts (
  code text PRIMARY KEY,
  name text NOT NULL
);
GRANT SELECT ON public.cgnc_accounts TO authenticated;
GRANT ALL ON public.cgnc_accounts TO service_role;
ALTER TABLE public.cgnc_accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read CGNC" ON public.cgnc_accounts FOR SELECT TO authenticated USING (true);

-- ============ Fiscal years ============
CREATE TABLE public.fiscal_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  label text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, start_date),
  CHECK (end_date > start_date)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.fiscal_years TO authenticated;
GRANT ALL ON public.fiscal_years TO service_role;
ALTER TABLE public.fiscal_years ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage fiscal years" ON public.fiscal_years FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ Accounts ============
CREATE TABLE public.accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  code text NOT NULL CHECK (code ~ '^[1-8][0-9]{3,7}$'),
  name text NOT NULL,
  is_custom boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (company_id, code)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.accounts TO authenticated;
GRANT ALL ON public.accounts TO service_role;
ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage accounts" ON public.accounts FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ Journal entries ============
CREATE TABLE public.journal_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  journal text NOT NULL CHECK (journal IN ('ACH','VTE','BQ','CAI','OD')),
  entry_date date NOT NULL,
  reference text,
  label text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','validated')),
  source text NOT NULL DEFAULT 'manual' CHECK (source IN ('manual','ai','invoice','bank')),
  created_by uuid DEFAULT auth.uid(),
  validated_by uuid,
  validated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX journal_entries_company_date_idx ON public.journal_entries (company_id, entry_date DESC, id);
CREATE INDEX journal_entries_company_status_idx ON public.journal_entries (company_id, status);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.journal_entries TO authenticated;
GRANT ALL ON public.journal_entries TO service_role;
ALTER TABLE public.journal_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage entries" ON public.journal_entries FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

CREATE TABLE public.entry_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entry_id uuid NOT NULL REFERENCES public.journal_entries(id) ON DELETE CASCADE,
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  account_id uuid NOT NULL REFERENCES public.accounts(id) ON DELETE RESTRICT,
  label text,
  debit numeric(14,2) NOT NULL DEFAULT 0 CHECK (debit >= 0),
  credit numeric(14,2) NOT NULL DEFAULT 0 CHECK (credit >= 0),
  position integer NOT NULL DEFAULT 0,
  CHECK (NOT (debit > 0 AND credit > 0))
);
CREATE INDEX entry_lines_entry_idx ON public.entry_lines (entry_id, position);
CREATE INDEX entry_lines_account_idx ON public.entry_lines (account_id);
CREATE INDEX entry_lines_company_idx ON public.entry_lines (company_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.entry_lines TO authenticated;
GRANT ALL ON public.entry_lines TO service_role;
ALTER TABLE public.entry_lines ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage entry lines" ON public.entry_lines FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ Invoices ============
CREATE TABLE public.invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('purchase','sale')),
  partner_name text NOT NULL,
  partner_ice text,
  invoice_number text,
  invoice_date date NOT NULL,
  due_date date,
  amount_ht numeric(14,2) NOT NULL DEFAULT 0,
  vat_rate numeric(5,2) NOT NULL DEFAULT 20,
  amount_vat numeric(14,2) NOT NULL DEFAULT 0,
  amount_ttc numeric(14,2) NOT NULL DEFAULT 0,
  paid_amount numeric(14,2) NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'unpaid' CHECK (status IN ('unpaid','partial','paid')),
  file_path text,
  file_name text,
  entry_id uuid REFERENCES public.journal_entries(id) ON DELETE SET NULL,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX invoices_company_date_idx ON public.invoices (company_id, invoice_date DESC, id);
CREATE INDEX invoices_entry_idx ON public.invoices (entry_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO authenticated;
GRANT ALL ON public.invoices TO service_role;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage invoices" ON public.invoices FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ Bank transactions ============
CREATE TABLE public.bank_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  tx_date date NOT NULL,
  label text NOT NULL,
  amount numeric(14,2) NOT NULL,
  reference text,
  matched_line_id uuid UNIQUE REFERENCES public.entry_lines(id) ON DELETE SET NULL,
  batch text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX bank_transactions_company_date_idx ON public.bank_transactions (company_id, tx_date DESC, id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.bank_transactions TO authenticated;
GRANT ALL ON public.bank_transactions TO service_role;
ALTER TABLE public.bank_transactions ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Company owners manage bank transactions" ON public.bank_transactions FOR ALL TO authenticated
  USING (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ Assistant conversations ============
CREATE TABLE public.chat_threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_id uuid NOT NULL REFERENCES public.companies(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  title text NOT NULL DEFAULT 'Nouvelle conversation',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_threads_company_idx ON public.chat_threads (company_id, updated_at DESC);
CREATE INDEX chat_threads_user_idx ON public.chat_threads (user_id);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_threads TO authenticated;
GRANT ALL ON public.chat_threads TO service_role;
ALTER TABLE public.chat_threads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own threads" ON public.chat_threads FOR ALL TO authenticated
  USING (user_id = (select auth.uid()) AND company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())))
  WITH CHECK (user_id = (select auth.uid()) AND company_id IN (SELECT id FROM public.companies WHERE owner_id = (select auth.uid())));

CREATE TABLE public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES public.chat_threads(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('user','assistant')),
  parts jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX chat_messages_thread_idx ON public.chat_messages (thread_id, created_at);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.chat_messages TO authenticated;
GRANT ALL ON public.chat_messages TO service_role;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own messages" ON public.chat_messages FOR ALL TO authenticated
  USING (thread_id IN (SELECT id FROM public.chat_threads WHERE user_id = (select auth.uid())))
  WITH CHECK (thread_id IN (SELECT id FROM public.chat_threads WHERE user_id = (select auth.uid())));

-- ============ Triggers ============
CREATE OR REPLACE FUNCTION public.init_company()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE y int := extract(year from current_date)::int;
BEGIN
  INSERT INTO public.accounts (company_id, code, name, is_custom)
    SELECT NEW.id, code, name, false FROM public.cgnc_accounts;
  INSERT INTO public.fiscal_years (company_id, label, start_date, end_date)
    VALUES (NEW.id, 'Exercice ' || y, make_date(y,1,1), make_date(y,12,31));
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.init_company() FROM public, anon, authenticated;
CREATE TRIGGER companies_init AFTER INSERT ON public.companies
  FOR EACH ROW EXECUTE FUNCTION public.init_company();

CREATE OR REPLACE FUNCTION public.guard_journal_entry()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE d numeric; c numeric; n int;
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.status := 'draft';
    NEW.validated_by := NULL;
    NEW.validated_at := NULL;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN
    IF OLD.status = 'validated' AND EXISTS (SELECT 1 FROM public.companies WHERE id = OLD.company_id) THEN
      RAISE EXCEPTION 'ENTRY_VALIDATED: une écriture validée ne peut pas être supprimée';
    END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'validated' THEN
    RAISE EXCEPTION 'ENTRY_VALIDATED: une écriture validée ne peut pas être modifiée';
  END IF;
  IF NEW.company_id <> OLD.company_id THEN
    RAISE EXCEPTION 'ENTRY_COMPANY: la société d''une écriture ne peut pas changer';
  END IF;
  IF NEW.status = 'validated' THEN
    SELECT coalesce(sum(debit),0), coalesce(sum(credit),0), count(*) INTO d, c, n
      FROM public.entry_lines WHERE entry_id = NEW.id;
    IF n < 2 OR d <= 0 OR d <> c THEN
      RAISE EXCEPTION 'ENTRY_UNBALANCED: écriture non équilibrée (débit % / crédit %)', d, c;
    END IF;
    NEW.validated_by := auth.uid();
    NEW.validated_at := now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER journal_entries_guard BEFORE INSERT OR UPDATE OR DELETE ON public.journal_entries
  FOR EACH ROW EXECUTE FUNCTION public.guard_journal_entry();

CREATE OR REPLACE FUNCTION public.guard_entry_line()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE e public.journal_entries%ROWTYPE; acc_company uuid;
BEGIN
  IF TG_OP = 'DELETE' THEN
    SELECT * INTO e FROM public.journal_entries WHERE id = OLD.entry_id;
    IF FOUND AND e.status = 'validated' THEN
      RAISE EXCEPTION 'ENTRY_VALIDATED: les lignes d''une écriture validée ne peuvent pas être supprimées';
    END IF;
    RETURN OLD;
  END IF;
  SELECT * INTO e FROM public.journal_entries WHERE id = NEW.entry_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'ENTRY_NOT_FOUND: écriture introuvable';
  END IF;
  IF e.status = 'validated' THEN
    RAISE EXCEPTION 'ENTRY_VALIDATED: les lignes d''une écriture validée ne peuvent pas être modifiées';
  END IF;
  NEW.company_id := e.company_id;
  SELECT company_id INTO acc_company FROM public.accounts WHERE id = NEW.account_id;
  IF acc_company IS DISTINCT FROM e.company_id THEN
    RAISE EXCEPTION 'ACCOUNT_COMPANY: le compte n''appartient pas à cette société';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER entry_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON public.entry_lines
  FOR EACH ROW EXECUTE FUNCTION public.guard_entry_line();

-- ============ Reporting functions (run as the caller, RLS applies) ============
CREATE OR REPLACE FUNCTION public.get_trial_balance(p_company uuid, p_from date, p_to date)
RETURNS TABLE (account_id uuid, code text, name text, debit numeric, credit numeric)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT a.id, a.code, a.name, coalesce(sum(l.debit),0), coalesce(sum(l.credit),0)
  FROM public.entry_lines l
  JOIN public.journal_entries e ON e.id = l.entry_id
  JOIN public.accounts a ON a.id = l.account_id
  WHERE e.company_id = p_company AND e.status = 'validated'
    AND (p_from IS NULL OR e.entry_date >= p_from)
    AND (p_to IS NULL OR e.entry_date <= p_to)
  GROUP BY a.id, a.code, a.name
  ORDER BY a.code
$$;

CREATE OR REPLACE FUNCTION public.get_monthly_movements(p_company uuid, p_from date, p_to date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT coalesce(jsonb_agg(jsonb_build_object('month', m, 'prefix', p, 'debit', d, 'credit', c) ORDER BY m, p), '[]'::jsonb)
  FROM (
    SELECT to_char(e.entry_date, 'YYYY-MM') AS m, left(a.code, 4) AS p, sum(l.debit) AS d, sum(l.credit) AS c
    FROM public.entry_lines l
    JOIN public.journal_entries e ON e.id = l.entry_id
    JOIN public.accounts a ON a.id = l.account_id
    WHERE e.company_id = p_company AND e.status = 'validated'
      AND e.entry_date >= p_from AND e.entry_date <= p_to
    GROUP BY 1, 2
  ) s
$$;

CREATE OR REPLACE FUNCTION public.get_invoice_outstanding(p_company uuid)
RETURNS TABLE (kind text, total numeric, overdue numeric, invoice_count bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$
  SELECT i.kind, coalesce(sum(i.amount_ttc - i.paid_amount),0),
         coalesce(sum(i.amount_ttc - i.paid_amount) FILTER (WHERE i.due_date < current_date),0),
         count(*)
  FROM public.invoices i
  WHERE i.company_id = p_company AND i.status <> 'paid'
  GROUP BY i.kind
$$;
REVOKE EXECUTE ON FUNCTION public.get_trial_balance(uuid, date, date) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.get_monthly_movements(uuid, date, date) FROM public, anon;
REVOKE EXECUTE ON FUNCTION public.get_invoice_outstanding(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.get_trial_balance(uuid, date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_monthly_movements(uuid, date, date) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_invoice_outstanding(uuid) TO authenticated, service_role;

-- ============ Document storage access ============
CREATE POLICY "Company owners read documents" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.companies WHERE owner_id = (select auth.uid())));
CREATE POLICY "Company owners upload documents" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'documents' AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.companies WHERE owner_id = (select auth.uid())));
CREATE POLICY "Company owners delete documents" ON storage.objects FOR DELETE TO authenticated
  USING (bucket_id = 'documents' AND (storage.foldername(name))[1] IN (SELECT id::text FROM public.companies WHERE owner_id = (select auth.uid())));

-- ============ CGNC seed ============
INSERT INTO public.cgnc_accounts (code, name) VALUES
('1111','Capital social'),
('1117','Capital personnel'),
('1140','Réserve légale'),
('1151','Réserves statutaires ou contractuelles'),
('1152','Réserves facultatives'),
('1161','Report à nouveau (solde créditeur)'),
('1169','Report à nouveau (solde débiteur)'),
('1181','Résultats nets en instance d''affectation (solde créditeur)'),
('1191','Résultat net de l''exercice (solde créditeur)'),
('1199','Résultat net de l''exercice (solde débiteur)'),
('1311','Subventions d''investissement reçues'),
('1481','Emprunts auprès des établissements de crédit'),
('1486','Fournisseurs d''immobilisations'),
('1511','Provisions pour litiges'),
('2111','Frais de constitution'),
('2113','Frais d''augmentation du capital'),
('2210','Immobilisation en recherche et développement'),
('2220','Brevets, marques, droits et valeurs similaires'),
('2230','Fonds commercial'),
('2311','Terrains nus'),
('2321','Bâtiments'),
('2332','Matériel et outillage'),
('2340','Matériel de transport'),
('2351','Mobilier de bureau'),
('2352','Matériel de bureau'),
('2355','Matériel informatique'),
('2356','Agencements, installations et aménagements divers'),
('2486','Dépôts et cautionnements versés'),
('2811','Amortissements des frais préliminaires'),
('2822','Amortissements des brevets, marques, droits et valeurs similaires'),
('2832','Amortissements des constructions'),
('2833','Amortissements des installations techniques, matériel et outillage'),
('2834','Amortissements du matériel de transport'),
('2835','Amortissements du mobilier, matériel de bureau et aménagements divers'),
('3111','Marchandises'),
('3121','Matières premières'),
('3122','Matières et fournitures consommables'),
('3151','Produits finis'),
('3411','Fournisseurs - avances et acomptes versés sur commandes d''exploitation'),
('3421','Clients'),
('3424','Clients douteux ou litigieux'),
('3425','Clients - effets à recevoir'),
('3427','Clients - factures à établir et créances sur travaux non encore facturables'),
('3431','Avances et acomptes au personnel'),
('3453','Acomptes sur impôts sur les résultats'),
('34551','État - TVA récupérable sur immobilisations'),
('34552','État - TVA récupérable sur charges'),
('3456','État - crédit de TVA (suivant déclaration)'),
('3458','État - autres comptes débiteurs'),
('3488','Divers débiteurs'),
('3491','Charges constatées d''avance'),
('3500','Titres et valeurs de placement'),
('3942','Provisions pour dépréciation des clients et comptes rattachés'),
('4411','Fournisseurs'),
('4415','Fournisseurs - effets à payer'),
('4417','Fournisseurs - factures non parvenues'),
('4421','Clients - avances et acomptes reçus sur commandes en cours'),
('4432','Rémunérations dues au personnel'),
('4441','Caisse Nationale de la Sécurité Sociale'),
('4443','Caisses de retraite'),
('4452','État - impôts, taxes et assimilés'),
('4453','État - impôts sur les résultats'),
('4455','État - TVA facturée'),
('4456','État - TVA due (suivant déclarations)'),
('4457','État - impôts et taxes à payer'),
('4463','Comptes courants des associés créditeurs'),
('4465','Associés - dividendes à payer'),
('4481','Dettes sur acquisitions d''immobilisations'),
('4488','Divers créanciers'),
('4491','Produits constatés d''avance'),
('4501','Provisions pour litiges'),
('5111','Chèques à encaisser ou à l''encaissement'),
('5113','Effets à encaisser ou à l''encaissement'),
('5141','Banques (soldes débiteurs)'),
('5146','Chèques postaux'),
('5161','Caisses'),
('5520','Crédits d''escompte'),
('5541','Banques (soldes créditeurs)'),
('6111','Achats de marchandises'),
('6114','Variation de stocks de marchandises'),
('6119','Rabais, remises et ristournes obtenus sur achats de marchandises'),
('6121','Achats de matières premières'),
('6122','Achats de matières et fournitures consommables'),
('6123','Achats d''emballages'),
('6124','Variation des stocks de matières et fournitures'),
('6125','Achats non stockés de matières et fournitures'),
('6126','Achats de travaux, études et prestations de service'),
('6131','Locations et charges locatives'),
('6132','Redevances de crédit-bail'),
('6133','Entretien et réparations'),
('6134','Primes d''assurances'),
('6135','Rémunérations du personnel extérieur à l''entreprise'),
('6136','Rémunérations d''intermédiaires et honoraires'),
('6141','Études, recherches et documentation'),
('6142','Transports'),
('6143','Déplacements, missions et réceptions'),
('6144','Publicité, publications et relations publiques'),
('6145','Frais postaux et frais de télécommunications'),
('6146','Cotisations et dons'),
('6147','Services bancaires'),
('6161','Impôts et taxes directs'),
('6165','Impôts et taxes indirects'),
('6167','Impôts, taxes et droits assimilés'),
('6171','Rémunérations du personnel'),
('6174','Charges sociales'),
('6181','Jetons de présence'),
('6182','Pertes sur créances irrécouvrables'),
('6191','Dotations d''exploitation aux amortissements de l''immobilisation en non-valeurs'),
('6192','Dotations d''exploitation aux amortissements des immobilisations incorporelles'),
('6193','Dotations d''exploitation aux amortissements des immobilisations corporelles'),
('6195','Dotations d''exploitation aux provisions pour risques et charges'),
('6196','Dotations d''exploitation aux provisions pour dépréciation de l''actif circulant'),
('6311','Intérêts des emprunts et dettes'),
('6331','Pertes de change propres à l''exercice'),
('6386','Escomptes accordés'),
('6513','Valeurs nettes d''amortissements des immobilisations corporelles cédées'),
('6583','Pénalités et amendes fiscales ou pénales'),
('6585','Créances devenues irrécouvrables'),
('6701','Impôts sur les bénéfices'),
('7111','Ventes de marchandises au Maroc'),
('7113','Ventes de marchandises à l''étranger'),
('7119','Rabais, remises et ristournes accordés par l''entreprise'),
('7121','Ventes de biens produits au Maroc'),
('7124','Ventes de services produits au Maroc'),
('7127','Ventes de produits accessoires'),
('7129','Rabais, remises et ristournes accordés par l''entreprise (biens et services produits)'),
('7131','Variation des stocks de produits en cours'),
('7132','Variation des stocks de biens produits'),
('7161','Subventions d''exploitation reçues au cours de l''exercice'),
('7182','Revenus des immeubles non affectés à l''exploitation'),
('7196','Reprises sur provisions pour dépréciation de l''actif circulant'),
('7321','Revenus des titres de participation'),
('7331','Gains de change propres à l''exercice'),
('7381','Intérêts et produits assimilés'),
('7386','Escomptes obtenus'),
('7513','Produits des cessions des immobilisations corporelles'),
('7577','Reprises sur subventions d''investissement de l''exercice'),
('7585','Rentrées sur créances soldées');
