# Mezin Compta

Build a professional SaaS web application called MEZIN COMPTA.

The application is an AI-powered accounting and financial management assistant specifically designed for Moroccan accounting professionals and businesses.

1. Design and identity

- Premium, modern and professional SaaS interface.
- Main language: French.
- Secondary language: Arabic.
- Responsive design for desktop, tablet and mobile.
- Navy blue, white and elegant turquoise accents.
- Professional accounting dashboard.
- Brand name: MEZIN COMPTA .

2. Authentication

- User registration and login.
- Secure user accounts.
- Personal workspace.
- Company management.

3. Main dashboard

Display:

- Total revenue.
- Total expenses.
- Cash balance.
- Outstanding invoices.
- VAT summary.
- Financial performance charts.
- Recent accounting operations.

4. Accounting modules

Create the following modules:

A. Comptabilité générale:

- Journal des achats.
- Journal des ventes.
- Journal de banque.
- Journal de caisse.
- Grand Livre.
- Balance générale.
- Chart of accounts based on Moroccan CGNC.

B. TVA et fiscalité:

- VAT calculations.
- VAT collected and deductible.
- Tax simulations.
- Tax reporting preparation.
- Fiscal year selection.

C. Analyse financière:

- Financial ratios.
- Profitability analysis.
- Liquidity analysis.
- Solvency analysis.
- Comparative financial reports.

D. Bilan et CPC:

- Balance sheet preparation.
- Income statement.
- Financial statements.
- Accounting consistency checks.

E. Gestion de trésorerie:

- Cash flow monitoring.
- Cash flow forecasts.
- Receivables and payables.
- Treasury dashboard.

F. Factures:

- Upload PDF and image invoices.
- Extract invoice information using AI.
- Suggest accounting entries.
- Detect duplicate invoices.

G. Rapprochement bancaire:

- Import bank statements.
- Match bank transactions with accounting entries.
- Detect unmatched transactions.
- Generate reconciliation reports.

5. AI Accounting Assistant

Create a dedicated AI chat interface where users can:

- Ask accounting questions in French or Arabic.
- Upload invoices and accounting documents.
- Request journal entries.
- Analyze financial statements.
- Calculate VAT.
- Generate Excel and PDF reports.

The assistant must follow Moroccan CGNC and applicable Moroccan tax regulations. It must cite the relevant sources and flag uncertain calculations.

6. Important technical requirements

- Use Supabase for authentication and database.
- Create secure multi-company data separation.
- Implement proper database relationships.
- Never expose API keys in frontend code.
- Include a clear human approval workflow before validating accounting entries.
- Do not invent accounting or tax rules.
- Build a functional application, not just a visual mockup.

Start by creating the complete responsive interface, navigation, dashboard, authentication pages and module layouts. Then implement the backend progressively.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c09bafcd-1ebb-5f17-bb19-80d92c5a74c4).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
