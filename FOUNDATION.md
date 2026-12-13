# Arrendatario Express — Product Foundation & Functional Specification

> **Document Scope:** Non-technical product foundation. Defines the problem, goals, users, brand/UX style, core functionalities, business model, and go-to-market strategy. Technical architecture and implementation roadmap are intentionally separated from this document.

---

## 1. Executive Summary

**Working Name:** Arrendatario Express *(alternatives to test: FichaArriendo, PostulaOK, RentaClara)*  
**Category:** Micro-SaaS for Independent Real Estate Brokers (PropTech / Workflow Automation)  
**Initial Market:** Chile (expandable to Colombia, Mexico, Peru, and Argentina)  
**One-Liner:** Turn chaotic WhatsApp inquiries and messy tenant PDFs into a fraud-checked, landlord-ready executive dossier (*Ficha del Postulante*) in 5 minutes.

Independent real estate brokers in Chile lose hours every week answering unqualified WhatsApp messages, chasing incomplete documents (paystubs, AFP certificates, SII tax folders, Dicom reports, guarantors), manually checking whether applicants meet the 3x income rule, worrying about Photoshopped paystubs, and forwarding messy folders of 14 PDFs to property owners.

**Arrendatario Express** gives any independent broker a single magic link per rental property. Candidates pre-qualify themselves and upload their documents on mobile in minutes; the system automatically extracts the numbers, cross-checks documents for inconsistencies and fraud signals, and produces a clean, broker-branded 1-page **Ficha del Postulante** ready to send to the property owner for one-click approval.

---

## 2. Goal & Business Objectives

### Primary Goal
Build a lean, solo-developer bootstrapped SaaS product that reaches **\$5,000–\$10,000 USD MRR** within 12–18 months by solving one high-frequency, painful, revenue-blocking workflow for independent Chilean rental brokers—without needing enterprise sales, a pre-existing network, or heavy third-party bureaucracy.

### Concrete Milestones
| Stage | Target | Definition of Success |
|---|---|---|
| **Validation (Weeks 1–2)** | 5+ interested brokers | 40 cold WhatsApp/email outreaches to active PortalInmobiliario brokers yield ≥5 brokers who test a prototype or commit to using it on their next listing. |
| **MVP Launch (Weeks 3–8)** | 10 paying brokers | Brokers actively run real rental listings through the platform and send generated *Fichas* to landlords. |
| **Early Traction (Months 3–6)** | \$1,500–\$2,500 MRR | ~40–60 paying brokers, low churn (<6%/mo), repeat usage across consecutive listings. |
| **Side-Project Target (Months 9–18)** | \$5,000–\$10,000 MRR | ~130–220 paying brokers across Chile (plus optional expansion to LatAm / micro-brokerages). |

---

## 3. The Problem Today (Why Brokers Bleed Time & Lose Deals)

Every time an independent broker publishes a rental apartment or house on PortalInmobiliario, TocToc, or Yapo, they repeat the exact same four-stage headache:

1. **The WhatsApp Avalanche:**  
   Within hours, 40–100 leads message *"¿Sigue disponible?"*. Roughly 70–80% do not qualify (move-in date is too far, income is too low, pets aren't allowed, no guarantor). Brokers waste evenings asking the same 6 questions over and over before scheduling visits.
2. **The Document-Chasing Marathon:**  
   Once someone wants to apply, the broker asks for documents over WhatsApp or email. Candidates send blurry phone photos of crumpled paystubs, forget pages, send only 2 of 3 months, forget the AFP certificate with employer RUT, or delay for days because their partner (*complemento de renta*) or *aval* hasn't sent their files yet.
3. **Manual Math & Hidden Fraud Risk:**  
   The broker manually opens 10–15 PDFs per applicant (and again for the co-applicant or *aval*) to calculate whether net income is ≥ 3x rent, check job tenure, read an independent worker's SII *Carpeta Tributaria* / F22, and check Dicom. Worse, **edited/Photoshopped *liquidaciones de sueldo*** are a growing pain in Chile—and brokers rarely have time to cross-check every paystub's employer RUT and taxable salary (*renta imponible*) line-by-line against the 12-month AFP certificate.
4. **An Unprofessional Handoff to the Property Owner:**  
   After all that work, the broker forwards 12 awkwardly named PDFs (`IMG_4821.jpg`, `liq_oct.pdf`, `certificado(2).pdf`) over WhatsApp to the landlord. Big proptechs (like Houm or Assetplan) present sleek dashboards; independent brokers look amateur—risking losing the landlord on the next property.

---

## 4. Target Users & Stakeholders

Every rental application involves **three distinct actors**. Designing clearly for all three is what makes the product sticky and self-marketing.

### 4.1 Primary User (The Buyer): Independent Broker / Micro-Brokerage (*Corredor Independiente*)
- **Profile:** Solo broker or small team (1–4 people) operating in Santiago, Viña del Mar, Concepción, and regional capitals. Closes 2–10 rentals per month.
- **Daily reality:** Lives on WhatsApp and PortalInmobiliario. Works on the go (visiting properties, answering clients between appointments). Doesn't want to migrate to a bloated \$200/mo real estate ERP.
- **Core motivations:**
  - Stop wasting hours filtering unqualified leads and chasing missing PDFs.
  - Catch fake documents or risky tenants *before* presenting them to the landlord (protecting their reputation).
  - Impress property owners with a polished, executive-grade presentation so owners keep giving them properties.
- **Where to find them publicly:** Every single one publishes their name, listings, and direct **WhatsApp number** publicly on PortalInmobiliario, TocToc, Yapo, Instagram, and Google Maps.

### 4.2 Secondary User (The Submitter): Rental Applicant (*Postulante* + optional *Co-postulante / Aval*)
- **Profile:** Dependent employee (*dependiente*), independent contractor/business owner (*independiente*), or foreign resident (*extranjero*) trying to rent an apartment quickly in a competitive market.
- **Daily reality:** Applies from their smartphone (often during work breaks or commuting). Anxious about losing the apartment if they take too long, and uneasy about sending sensitive ID and salary files over unsecured WhatsApp chats.
- **Core motivations:**
  - Know immediately what documents are needed (in plain Spanish, with quick tips on where to download AFP/SII certificates).
  - Upload fast from mobile and know right away if a file is accepted or missing something.
  - Let their partner or *aval* upload their own private financial documents directly via a separate link.

### 4.3 Tertiary Stakeholder (The Viral Engine): Property Owner (*Propietario / Inversionista*)
- **Profile:** Individual landlord or retail real-estate investor with 1–10 apartments. Busy professional who hired a broker specifically so they wouldn't have to deal with paperwork.
- **Core motivations:**
  - Never open 14 raw PDFs on their phone.
  - See in 30 seconds: *Can this person reliably pay the rent? Is their job real and stable? Are there any red flags?*
  - Click "Approve" or "Ask for another candidate" cleanly.
- **Why they matter for growth:** When a landlord receives a crisp, trustworthy *Ficha del Postulante*, they remember the broker—and when brokers co-broker (*canje*), the other broker immediately sees the tool and asks what software generated it.

---

## 5. Product Style, Tone & UX Principles

### Visual Aesthetic
- **Inspiration:** Clean, modern FinTech / Legal-Tech trust (**Stripe / Fintoc / Linear** simplicity—never cluttered bank portals, never loud "AI gimmick" gradients).
- **Color Palette:**
  - Clean white / soft off-white backgrounds (`#FFFFFF` / `#F8FAFC`) for high readability and crisp PDF printing.
  - Deep trust navy or slate charcoal (`#0F172A` / `#1E293B`) for primary typography and authority.
  - Accent color: Confident emerald or deep royal blue for primary actions.
  - Semantic verification traffic lights: **Green** (Verified / Meets rule), **Amber** (Needs broker review), **Red** (Alert / Inconsistency / Missing).
- **Typography:** Crisp sans-serif (e.g., Inter / Plus Jakarta Sans) with tabular numerals (`tabular-nums`) so CLP amounts, UF values, RUTs, and income ratios align cleanly like a financial statement.

### Core UX Principles
1. **WhatsApp-Adjacent, Not WhatsApp-Replacement:** Never force brokers to abandon their existing WhatsApp. Every key action gives a **1-click shareable link** and a **ready-to-paste WhatsApp message**.
2. **Mobile-First for Applicants, Fast-Triage for Brokers:** 90% of applicants complete everything on a phone screen (native camera + PDF picker). Brokers can triage on mobile between visits or compare side-by-side on desktop.
3. **Radical Clarity in Plain Chilean Spanish:** Speak the exact local vocabulary (*liquidación de sueldo, renta líquida, renta imponible, cotizaciones AFP, Carpeta Tributaria SII, F22, complemento de renta, aval / codeudor solidario, gastos comunes, UF*).
4. **Visible Privacy & Trust Signals:** Applicants see the broker's real name/logo, a clear consent notice, and a visible data-retention policy (e.g., *"Tus documentos se eliminan automáticamente a los 30 días"*, aligned with Chile's Ley 21.719 privacy expectations).

---

## 6. Core Functionalities (Detailed Solution Definition)

The product revolves around **five tightly connected core modules** that cover the entire workflow from first inquiry to landlord approval—nothing more, nothing less.

---

### Module 1: 30-Second Rental Listing Setup
**Purpose:** Let the broker spin up a dedicated application funnel for any rental property in under a minute.

- **Fast Property Creation:**
  - Broker creates a listing manually **or** pastes an existing PortalInmobiliario / TocToc / Yapo URL to pre-fill key details (title, comuna, monthly rent in CLP or UF, estimated *gastos comunes*, pets allowed, parking, available move-in date).
- **Customizable Screening Rules (Pre-filled with Chilean Defaults):**
  - **Income multiplier:** Default `3x` monthly rent (adjustable to `2.5x`, `3.5x`, `4x`), with a toggle for whether *gastos comunes* are included in the threshold.
  - **Complemento de Renta:** Allow two co-applicants to combine incomes? (`Sí / No`).
  - **Aval / Codeudor Solidario:** `Siempre requerido` / `Solo si no cumple requisitos` / `No requerido`.
  - **Minimum job tenure:** Default `6 meses` (or `12 meses` / `Sin mínimo`).
  - **Required documents toggle:** Standard preset per applicant type (*Dependiente*, *Independiente*, *Extranjero*), with ability to turn individual docs on/off (e.g., require 3 vs. 6 paystubs, make Dicom optional or mandatory).
- **Instant Distribution Outputs:**
  - Unique, clean property link (e.g., `app.arrendatarioexpress.cl/p/providencia-2d2b`).
  - **1-click "Copiar mensaje para WhatsApp":** Generates a polite, customizable reply brokers paste directly into PortalInmobiliario or WhatsApp chats (e.g., *"¡Hola! Sí, el depto en Providencia sigue disponible. Para agendar visita / postular rápido, completa tus datos en 2 minutos aquí: [link]"*).

---

### Module 2: Guided Applicant Intake Portal (Pre-Qualification + Smart Upload)
**Purpose:** Filter unqualified leads *before* wasting time, and collect complete, legible Chilean documents without back-and-forth chasing.

#### Step A — 60-Second Pre-Qualification (Runs Before Document Uploads)
Applicants answer a short, mobile-friendly flow:
- Full name, WhatsApp phone, email.
- Desired move-in date, number of occupants, pets (`Sí / No` + type).
- Employment profile: `Trabajador Dependiente`, `Independiente / Honorarios / Empresa`, or `Mixto`.
- Declared monthly net income (*renta líquida aproximada*) + whether they will **complementar renta** with a co-applicant.
- Whether they have an **aval / codeudor solidario** if needed.
- **Outcome:**
  - If they pass the broker's basic rules → smoothly proceed to Step B (Document Upload) or, if the broker configured *"Solo pre-calificar antes de visita"*, notify the broker to schedule a visit first and unlock uploads later.
  - If they fail a hard rule (e.g., income far below threshold with no co-applicant, incompatible move-in date, disallowed pets) → politely confirm submission without promising a visit, and automatically tag them in the broker's dashboard as **"No cumple criterios básicos"**.

#### Step B — Dynamic Chilean Document Checklist & Smart Upload
Displays *only* the exact documents needed for that applicant's profile, with short 1-line help tooltips (*"¿Dónde lo descargo?"*):

- **Trabajador Dependiente:**
  1. Cédula de identidad vigente (ambos lados) — *or passport/RUT provisorio + residencia en trámite for foreigners*.
  2. Últimas 3 (or 6) liquidaciones de sueldo.
  3. Certificado de últimas 12 cotizaciones de AFP *(con RUT del empleador)*.
  4. Contrato de trabajo o Certificado de Antigüedad Laboral *(optional/configurable)*.
  5. Informe comercial *(Dicom Equifax Platinum / Destácame / Informe de Deudas CMF)*.
- **Trabajador Independiente:**
  1. Cédula de identidad vigente.
  2. Carpeta Tributaria electrónica del SII *(para solicitar créditos)*.
  3. Última(s) Declaración(es) de Renta (Formulario 22).
  4. Resumen de Boletas de Honorarios (últimos 6 meses) y/o últimos 6 Formularios 29 (IVA) *(si aplica)*.
  5. Informe comercial *(Dicom / CMF)*.
- **Co-postulante (*Complemento de Renta*) & *Aval / Codeudor Solidario*:**
  - **Private Delegate Link:** The main applicant simply enters the partner's or *aval*'s name and clicks **"Copiar enlace privado para mi Aval / Co-postulante"**. That person uploads their own sensitive financial documents directly into the same application—never exposing their paystubs to anyone else, and automatically linking everything under one case.
- **Instant Upload Sanity Checks (In Real Time):**
  - Rejects unreadable/blurry photos immediately and asks for a clearer shot.
  - Detects wrong document type (e.g., uploaded an ID photo in the AFP slot).
  - Detects incomplete series (e.g., *"Detectamos liquidaciones de Septiembre y Octubre; falta Noviembre"*).
  - **Save & Resume:** Applicants can leave and return via magic link; progress bar shows exact completion (`4 de 5 documentos listos`).

---

### Module 3: Automated Extraction & Cross-Verification Engine (The Core Value)
**Purpose:** Eliminate manual PDF reading and catch subtle inconsistencies or falsified documents automatically.

#### Structured Data Extraction
Reads standard Chilean PDFs and photos and turns them into structured fields:
- **Identity:** Full name, RUT (format + check-digit validation), document expiry date.
- **Dependent Income:** Net salary (*sueldo líquido*), gross/taxable salary (*sueldo imponible*), bonuses/variable pay vs. base pay, employer legal name & RUT, contract start date, per-month breakdown.
- **AFP Continuity:** Months contributed in the last 12 months, employer RUT per month, reported taxable income (*renta imponible*), detection of unpaid/declared-only periods (*declaradas y no pagadas*) or employment gaps.
- **Independent Income:** Average monthly gross/net income from SII Carpeta Tributaria / Boletas / F22, activity start date, tax compliance continuity.
- **Commercial / Credit Report:** Report date, total overdue amount (*morosidades/protestos*), number of active adverse records, financial debt load (if CMF report provided).

#### Automated Verification & Red-Flag Rules
Every application runs through a transparent checklist of objective checks:
1. **Rent-to-Income Ratio Check:** Computes exact ratio (e.g., `3.6x`) using both **average** and **minimum** recent monthly income (separating recurring base salary from one-off bonuses), combining co-applicant income if *complemento de renta* is active.
2. **Liquidación ↔ AFP Cross-Check *(Anti-Fraud Core)*:**
   - Does the **Employer RUT** on the paystubs match the Employer RUT paying AFP contributions?
   - Does the **Renta Imponible** on the paystubs align closely with the **Renta Imponible** reported in the AFP certificate? *(Catches the #1 DIY fraud in Chile: inflating numbers on a paystub PDF without matching official AFP records.)*
3. **Identity Consistency Check:** Verifies that the RUT and full name match identically across Cédula, Liquidaciones, AFP, and Commercial Report.
4. **Document Freshness & Integrity Signals:** Flags expired IDs, commercial reports older than 30 days, missing sequential paystub months, or suspicious PDF editing/tampering indicators.
5. **Employment Stability Check:** Flags tenure below the broker's threshold (e.g., <6 months) or multi-month gaps in the last 12 AFP contributions.

> **Important Framing Principle:** All automated checks are presented as **objective verification signals and review alerts** (e.g., *"Alerta: La renta imponible en liquidación de Octubre (\$2.100.000) difiere significativamente de la cotización AFP (\$1.350.000)"*)—empowering the broker's judgment without claiming legal credit-bureau authority.

---

### Module 4: Broker Triage Dashboard & Side-by-Side Comparison
**Purpose:** Give the broker complete visibility across all active listings and applicants in 30 seconds.

- **Per-Property Pipeline:**  
  Clear status buckets: `Pre-calificando` → `Docs Incompletos` → `Listo para Revisar` → `Enviado al Propietario` → `Aprobado / Descartado`.
- **1-Click Missing Document Reminder:**  
  For any `Docs Incompletos` applicant, clicking **"Recordar por WhatsApp"** generates a tailored message listing *only* the missing files (e.g., *"Hola Camila, solo nos falta tu certificado de AFP de los últimos 12 meses y la cédula de tu aval para presentar tu carpeta al propietario. Puedes subirlos aquí: [link]"*).
- **Side-by-Side Candidate Comparison:**  
  When multiple qualified applicants apply to the same property, view them in a single comparison grid:
  - Verified Net Income & Ratio (`3.8x` vs `3.1x`)
  - Employment Stability (`12/12 AFP` vs `5/12 AFP`)
  - Commercial Status (`Sin morosidades` vs `1 alerta`)
  - Complemento / Aval status
  - Move-in date & Pets
  - Red/Amber flag count
- **Broker Review & Human Context:**  
  Before sharing with the landlord, the broker can inspect every extracted number alongside the original document, mark an alert as *"Revisado / Aclarado"* with a note (e.g., *"Difiere por bono anual confirmado por RRHH"*), and add a short personal recommendation (*"Excelente trato en la visita, busca arriendo largo plazo"*).

---

### Module 5: The Branded "Ficha del Postulante" (Landlord Deliverable)
**Purpose:** Make the broker look like a top-tier agency and let the landlord decide in 60 seconds.

- **Two Delivery Formats:**
  1. **Executive 1-Page PDF:** Crisp, print-ready summary designed to forward via WhatsApp or email.
  2. **Secure Shareable Web Link:** Mobile-friendly interactive report (with optional access PIN and automatic expiration) where the landlord can inspect the summary and respond in 1 click.
- **What the Landlord Sees:**
  - **Broker Branding Header:** Broker's logo, name, phone/WhatsApp, and property summary.
  - **Executive Verdict Banner:** Applicant name(s), profile type, verified monthly income, Rent-to-Income ratio (`3.8x`), and clear match indicator.
  - **Financial & Stability Breakdown:** Monthly income trend (3–6 months), employer & tenure, 12-month AFP continuity badge, co-applicant / *aval* summary, commercial report summary.
  - **Verification Checklist:** Clear green checks for all passed validations + concise callouts of any Amber/Red items + the broker's commentary.
  - **Optional Supporting Folder:** Toggle to let the landlord view or download a neatly renamed, organized bundle of original documents (`01_Cedula.pdf`, `02_Liquidaciones.pdf`, `03_AFP_12m.pdf`, `04_Dicom.pdf`).
  - **1-Click Landlord Decision (on Web Link):** Buttons for **"Aprobar Postulante"**, **"Solicitar más información"**, or **"Ver otro candidato"**—immediately notifying the broker.

---

## 7. Explicit V1 Scope Boundaries (What We Will NOT Build Yet)

To ship fast as a solo developer and avoid building a bloated product, V1 deliberately **excludes**:

- **No full Real Estate CRM or portal multiposting:** Brokers already use PortalInmobiliario, Tokko, Proppit, or spreadsheets. We plug into their workflow via a link—zero migration friction.
- **No direct Equifax/Dicom API reselling in V1:** Bureau contracts require slow legal onboarding and monthly minimums. Chilean applicants already download and submit their own Dicom/Destácame/CMF PDFs; direct paid bureau checks will be a **V2 upsell**.
- **No contract drafting, e-signature, or notary workflow:** Focus 100% on *pre-qualification → verification → landlord approval*. Lease generation can be a V2/V3 add-on once brokers already trust us with every applicant.
- **No automated WhatsApp Business API chatbot in V1:** Meta Business verification and per-conversation templates add unnecessary setup friction for solo brokers. Smart links + 1-click WhatsApp message templates work instantly with every broker's existing personal WhatsApp.
- **No monthly rent collection or accounting:** Stay sharply focused on tenant placement.

---

## 8. Business Model & Pricing Strategy

### Value-Based Positioning
A single residential rental commission in Chile is typically **50% of one month's rent** (~\$250.000–\$600.000 CLP per side). If the tool saves a broker 4–6 hours per listing, helps them close 1 extra rental faster, or prevents 1 bad tenant, paying **\$35.000–\$70.000 CLP/month** is a no-brainer.

### Account, Profiles & Multi-Company Billing Model
- **1 Personal Login → N Companies (Workspaces):** Every person registers once (`users` via email/password or Google) and accesses a single unified panel. A user can create and switch between multiple companies/brokerages (`brokers` / workspaces) AND belong to team brokerages via `workspace_members` (`owner` | `admin` | `agent`).
- **Billing & Data Isolation per Company:** Subscriptions, credit balances, branding (logo, WhatsApp, Ficha header), SII tax metadata (`tax_rut`, `razon_social`), properties, and applicant PII (Ley 21.719) are strictly isolated per company/workspace.
- **Anti-Abuse Free Trial Guardrail:** The 3-evaluation **Prueba Gratis** is granted **once per personal User** (on their auto-created default workspace). Additional companies created under the same user start with `0` credits and activate via a monthly plan or a low-friction **Pack Prepago ($19.900 CLP / 5 credits / 6 months)** — ideal for secondary or low-volume companies.

### Proposed Pricing Tiers (Chile Launch — Per Company / Workspace)
- **Prueba Gratis (No credit card, 1x per user):** **3 full candidate evaluations** on the user's initial workspace so a broker can test the product on a real rental listing and send a real *Ficha* to a landlord before paying a peso.
- **Plan Independiente — \$34.900 CLP/mes (~1 UF / ~\$37 USD):**
  - Unlimited active property links & pre-qualifications (1 seat).
  - Up to **15 full AI document evaluations / month**.
  - Custom broker branding on the *Ficha del Postulante*.
- **Plan Pro / Corredora — \$69.900 CLP/mes (~2 UF / ~\$75 USD):**
  - Up to **50 full AI document evaluations / month**.
  - **Up to 3 team seats** (`+$14.900 CLP/mes` per extra seat) + side-by-side comparison + organized ZIP/PDF archive export + custom branding without platform watermark.
- **Pack Prepago (Low-Volume & Secondary Company Option) — \$19.900 CLP:**
  - 5 evaluations (valid for 6 months) for occasional brokers or secondary companies under the same user profile.

### Math to \$5k–\$10k MRR
- **\$5,000 MRR:** ~110 Independiente + 15 Pro accounts (125 total paying customers).
- **\$10,000 MRR:** ~180 Independiente + 45 Pro accounts (225 total paying customers).

---

## 9. Zero-Network Go-To-Market Playbook

Because we are starting with zero warm contacts, distribution is built around **public broker directories and natural product virality**:

1. **Direct Outreach to Fresh Listings (Weeks 1–12):**  
   Every day, hundreds of independent brokers publish new rental listings on PortalInmobiliario, TocToc, and Yapo with their WhatsApp number publicly visible. Reaching out within 24 hours of a fresh listing hits them at **peak inbox pain** with a 20-second demo video showing a real Chilean *Ficha del Postulante*.
2. **Built-in Product Virality (Landlords & *Canje*):**  
   Every *Ficha* generated on the Free and Independiente plans carries a subtle, tasteful footer: *"Evaluación verificada con Arrendatario Express"*. Landlords share it with spouses/partners, and co-brokering agents (*canje*) see it and sign up organically.
3. **Free Lead-Magnet Utility (SEO & WhatsApp Shares):**  
   A free public page: *"Checklist de documentos para arrendar en Chile + Calculadora de renta 3x (UF/CLP)"* that brokers can share with clients and that captures organic Chilean search traffic.

---

## 10. Pre-Code Validation Checklist (Do Before Writing Code)

Before committing to a full build, confirm these 4 signals with real brokers:
1. Create a **sample 1-page Ficha del Postulante** (designed cleanly using realistic dummy Chilean data) and a **20-second demo clip**.
2. Reach out to **40 independent brokers** currently posting rentals on PortalInmobiliario.
3. Ask 3 simple questions:
   - *How are you currently collecting and checking tenant documents?*
   - *Have you run into fake/edited paystubs or missing AFP info lately?*
   - *If you could paste a link on WhatsApp and get this exact 1-page Ficha for your landlord in 2 minutes, would you use it on your next listing for ~\$35.000 CLP/mes?*
4. **Go/No-Go Bar:** At least **5–8 brokers** ask to try it immediately on an active listing (and reveal any must-have document types or edge cases we should refine in this document before coding).
