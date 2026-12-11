// Property Desk: default data shape, option lists and starter content.
// Starter content is added only when the user asks for it, and stays editable.
(function () {
  'use strict';
  const PA = window.PA;

  // Schema version 1. See docs/plan/property-desk.md "Data model".
  // The `files` map (file id -> details) is added by the shared store, not here.
  PA.defaults = () => ({
    version: 1,
    meta: { createdAt: PA.today(), setupDone: false, starter: {} },
    home: {
      name: '', builder: '', builderEntity: '', builderPanLast4: '', builderResident: 'yes',
      project: '', unit: '', tower: '', floor: '', parking: '', state: 'Maharashtra', city: '',
      carpetSqft: { agreement: null, rera: null, measured: null },
      agreementValue: null, stampDutyValue: null,
      bookingDate: '', agreementDate: '', registrationDate: '', registrationNo: '',
      promisedPossession: '', graceMonths: null, expectedPossession: '', possessionDate: '',
      rera: { no: '', link: '', completionDate: '', extensions: [], qpr: [] },
      owners: [],
    },
    payers: [],
    costHeads: [],
    demands: [],
    payments: [],
    tdsEntries: [],
    builderStatements: [],
    loan: {
      lender: '', ref: '', sanctioned: null, sanctionDate: '', sanctionValidTill: '',
      tenureMonths: 240, emiDay: null, phase: 'preEmi', emiStart: '',
      benchmark: '', spread: null, resetEvery: '', onRateChange: 'tenure',
      borrowerIds: [], insurance: '', notes: '',
    },
    loanTerms: [],
    loanEntries: [],
    lenderStatements: [],
    stages: [],
    visits: [],
    docs: [],
    running: [],
    people: [],
    links: [],
    log: [],
    tasks: [],
    notes: [],
    checks: { possession: {} },
    settings: {
      currency: 'INR',
      demandDueDays: 15,
      tdsRatePct: 1,
      tdsBase: 'exGst',
      tdsThreshold: 5000000,
      tdsDepositDays: 30, // counted from the end of the month of deduction
      tdsCertDays: 15, // counted from the deposit due date
      tdsLateFeePerDay: 200, // estimate only; the portal shows the real figure
      tdsInterestPct: 1.5, // per month or part of a month, late deposit (estimate)
      loanSharePct: null, // null = undisbursed loan / unpaid cost
      formNames: { tdsReturn: 'Form 141', tdsCertificate: 'Form 132' },
      delayInterestPct: 10.95,
    },
    summary: {},
  });

  // Payments, TDS and the loan model only read these keys. Old (before 1 Apr 2026) form names
  // are fixed: they belong to the old law and never change.
  PA.oldForms = { since: '2026-04-01', tdsReturn: 'Form 26QB', tdsCertificate: 'Form 16B' };

  // ---------- option lists ----------
  const O = PA.opts;
  O.payee = [['builder', 'Builder'], ['government', 'Government (stamp duty, registration)'], ['lender', 'Lender'], ['other', 'Other']];
  O.payerKind = [['own', 'Own money'], ['familyGift', 'Family gift'], ['familyLoan', 'Family loan'], ['other', 'Other']];
  O.headKind = [
    ['agreement', 'Agreement value'], ['stampDuty', 'Stamp duty'], ['registration', 'Registration fee'],
    ['loanCharges', 'Lender charges'], ['maintenance', 'Maintenance and deposits'], ['other', 'Other'],
  ];
  O.mode = [['bank', 'Bank transfer (NEFT / RTGS / IMPS)'], ['cheque', 'Cheque / DD'], ['upi', 'UPI'], ['card', 'Card'], ['loan', 'Loan pay-out by the bank'], ['cash', 'Cash'], ['other', 'Other']];
  O.stageStatus = [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']];
  O.instalment = [['first', 'First instalment'], ['later', 'Later instalment'], ['last', 'Last instalment']];
  O.tdsBase = [['exGst', 'Amount without GST'], ['inclGst', 'Amount with GST']];
  O.loanPhase = [['preEmi', 'Pre-EMI (interest only until EMI starts)'], ['emi', 'EMI from the first pay-out (tranche EMI)']];
  O.onRateChange = [['tenure', 'Tenure changes, EMI stays'], ['emi', 'EMI changes, tenure stays']];
  O.loanEntryKind = [['preEmi', 'Pre-EMI (interest)'], ['emi', 'EMI'], ['prepayment', 'Prepayment'], ['charge', 'Charge or fee']];
  O.docStatus = [['have', 'Have the original'], ['copy', 'Have a copy'], ['pending', 'Pending'], ['na', 'Not needed']];
  O.docCat = [
    ['booking', 'Booking & agreement'], ['project', 'Builder & project'], ['payments', 'Payments'], ['loan', 'Loan'],
    ['tax', 'Tax'], ['family', 'Family money'], ['identity', 'Identity (status only)'], ['possession', 'Possession'], ['other', 'Other'],
  ];
  O.runningKind = [['propertyTax', 'Property tax'], ['maintenance', 'Maintenance'], ['insurance', 'Home insurance'], ['repair', 'Repair'], ['other', 'Other']];
  O.channel = [['call', 'Call'], ['email', 'Email'], ['letter', 'Letter'], ['visit', 'Visit'], ['message', 'Message']];
  O.linkGroup = [['tax', 'Tax & TDS'], ['registration', 'Registration'], ['project', 'Project'], ['propertyTax', 'Property tax'], ['loan', 'Loan'], ['builder', 'Builder'], ['utilities', 'Utilities'], ['documents', 'Documents'], ['other', 'Other']];

  // ---------- starter content ----------
  const S = (PA.starter = {});
  const uid = () => PA.uid();

  // [name, kind, payee]
  S.costHeads = () => [
    ['Agreement value', 'agreement', 'builder'], ['Stamp duty', 'stampDuty', 'government'], ['Registration fee', 'registration', 'government'],
    ['Legal and document charges', 'other', 'builder'], ['Parking', 'other', 'builder'], ['Club / amenities', 'other', 'builder'],
    ['Maintenance deposit', 'maintenance', 'builder'], ['Society formation', 'other', 'builder'],
    ['Electricity and water connection', 'other', 'builder'], ['Loan processing fee', 'loanCharges', 'lender'],
    ['Mortgage registration charges', 'loanCharges', 'government'], ['Other lender charges', 'loanCharges', 'lender'],
    ['Home insurance', 'other', 'other'], ['Brokerage', 'other', 'other'], ['Late-payment interest (if any)', 'other', 'builder'],
  ].map((x) => ({ id: uid(), name: x[0], kind: x[1], payee: x[2], amount: null, gst: null, notes: '' }));

  S.stages = (floors) => {
    const n = Math.max(0, Math.min(80, Math.round(Number(floors) || 0)));
    const names = ['Booking', 'Agreement', 'Excavation', 'Plinth'];
    for (let i = 1; i <= n; i++) names.push('Slab ' + i);
    names.push('Brickwork', 'Plaster', 'Flooring and tiling', 'Doors, windows and fittings', 'Lifts and common areas', 'Occupancy certificate', 'Possession');
    return names.map((name) => ({ id: uid(), name, status: 'todo', doneOn: '', expectedOn: '', notes: '' }));
  };

  // [category, name]
  S.docs = () => [
    ['booking', 'Booking form'], ['booking', 'Allotment letter'], ['booking', 'Agreement for sale (registered)'],
    ['booking', 'Registration receipt'], ['booking', 'Stamp duty and registration proof'], ['booking', 'Index II / registration extract'],
    ['project', 'RERA registration certificate'], ['project', 'Approved plan'], ['project', 'Commencement certificate'],
    ['project', 'Title report / legal opinion'], ['project', 'Land record extract (7/12 or property card), if applicable'],
    ['project', 'No-objection letter from the builder’s lender'],
    ['payments', 'Demand letters'], ['payments', 'Stage completion certificates sent with demands'], ['payments', 'Payment receipts'],
    ['payments', 'Builder’s statement of account'], ['payments', 'GST invoices'],
    ['loan', 'Sanction letter'], ['loan', 'Loan agreement'], ['loan', 'Tranche (disbursement) letters'],
    ['loan', 'List of documents held by the lender'], ['loan', 'Repayment schedule'], ['loan', 'Rate change letters'],
    ['loan', 'Loan statements'], ['loan', 'Yearly interest certificates'], ['loan', 'Loan insurance policy'],
    ['tax', 'TDS payment proofs'], ['tax', 'TDS certificates'],
    ['family', 'Gift letter or loan note for money from family (if any)'],
    ['identity', 'Buyer identity and address papers given to the builder'], ['identity', 'Co-buyer identity and address papers given to the builder'],
    ['identity', 'Identity and address papers given to the lender'],
    ['possession', 'Occupancy certificate'], ['possession', 'Completion certificate'], ['possession', 'Possession letter'],
    ['possession', 'Parking allotment letter'], ['possession', 'Key handover note'], ['possession', 'Society share certificate'],
    ['possession', 'Property tax records'], ['possession', 'Electricity and water transfer'],
  ].map((x) => ({ id: uid(), name: x[1], category: x[0], status: x[0] === 'possession' ? 'na' : 'pending', originalWith: '', date: '', expiry: '', files: [], link: null, notes: '' }));

  // [title, days from today]
  S.tasks = () => [
    ['Ask the builder for a statement of account (every 6 months)', 14],
    ['Ask the lender for the yearly interest certificate (each April)', 30],
    ['Before the first TDS payment: confirm the builder entity, its tax status and the stamp-duty value with your CA', 7],
    ['Keep proofs of your own contribution for the lender', 14],
    ['Ask the lender which government schemes, if any, apply', 30],
  ].map((x) => ({ id: uid(), title: x[0], due: PA.addDays(PA.today(), x[1]), done: false, notes: '' }));

  // [group, title, url, note, pinned]. Each was opened and checked on 11 Dec 2026.
  S.links = () => [
    ['tax', 'Pay TDS (e-filing portal, log in)', 'https://www.incometax.gov.in/iec/foportal/', 'Log in with PAN → e-File → e-Pay Tax → New Payment → Form 141 → Schedule B. Post-login only.', true],
    ['tax', 'Get TDS certificate (TRACES)', 'https://www.tdscpc.gov.in/', 'Download Form 132 (Form 16B for payments before 1 Apr 2026) and give it to the builder.', true],
    ['tax', 'e-Pay Tax help', 'https://www.incometax.gov.in/iec/foportal/newdownloads/e-pay-tax', 'How e-Pay Tax works, challan status.', false],
    ['tax', 'AIS (annual information statement)', 'https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/ais-annual-information-statement', 'After login: e-File → Income Tax Return → View AIS. Check TDS and loan interest are reported.', false],
    ['registration', 'IGR Maharashtra (stamp duty and registration)', 'https://igrmaharashtra.gov.in/', 'Stamp duty, ready reckoner value, registered agreement and Index II.', false],
    ['project', 'MahaRERA', 'https://maharera.maharashtra.gov.in/', 'Project status, quarterly progress reports, completion date, complaints.', false],
    ['project', 'MahaRERA project search', 'https://maharera.maharashtra.gov.in/projects-search-result', 'Find the project page by its RERA number.', false],
    ['propertyTax', 'Mumbai (BMC) property tax', 'https://ptaxportal.mcgm.gov.in/CitizenPortal/', 'After possession. Delete if the home is not in Mumbai.', false],
    ['propertyTax', 'Thane (TMC) property tax', 'https://propertytax.thanecity.gov.in/', 'After possession. Delete if the home is not in Thane.', false],
    ['loan', 'CERSAI', 'https://www.cersai.org.in/', 'Check the lender’s charge on the property.', false],
    ['documents', 'DigiLocker', 'https://www.digilocker.gov.in/', 'Official copies of papers.', false],
  ].map((x) => ({ id: uid(), group: x[0], title: x[1], url: x[2], note: x[3], pinned: x[4] }));

  const it = (id, text, hint) => ({ id, text, hint });

  // Ticked on each demand before paying it.
  S.demandChecks = [
    it('flat', 'Flat and agreement number are right'),
    it('milestone', 'Milestone matches the agreement schedule'),
    it('cumulative', 'Cumulative paid so far matches your records'),
    it('gst', 'GST is shown separately'),
    it('tds', 'TDS to keep back is shown or agreed'),
    it('due', 'Due date noted'),
    it('account', 'Builder bank account and entity are the same as in the agreement', 'A changed account in a demand letter is a warning sign: call the builder'),
    it('rera', 'Stage matches the latest RERA quarterly report'),
    it('lender', 'Lender has approved the stage (for a loan pay-out)'),
  ];

  S.possession = [
    it('oc', 'Occupancy certificate seen', 'For this building or wing, not only “keys ready”'),
    it('carpet', 'Carpet area measured and checked against the agreement'),
    it('final', 'Final builder statement reconciled before the last payment', 'Agreement value, GST, TDS deposited, maintenance and deposits, interest or late charges, parking'),
    it('dues', 'All dues paid and all receipts in hand'),
    it('tds', 'All TDS credited by the builder'),
    it('lender', 'Lender’s final pay-out done or no-dues letter received'),
    it('snag', 'Snag walk done, list with dated photos, builder’s written acknowledgement'),
    it('keys', 'Meters and keys handed over'),
    it('society', 'Society formed', 'The builder must start it within 3 months of 51% of flats being booked'),
    it('accounts', 'Property tax and utility accounts in your name'),
  ];
})();
