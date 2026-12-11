// Default data shape, option lists, starter content, checklists and the roadmap.
(function () {
  'use strict';
  const PA = window.PA;
  const C = PA.calc;
  const num = C.num;

  PA.defaults = () => ({
    version: 2,
    meta: { createdAt: PA.today(), setupDone: false },
    profile: { name: '', partnerName: '', dob: '', city: '', income: null, partnerIncome: null, otherIncome: null, monthlyExpenses: null },
    // Common rules of thumb used as starting points. All editable in Settings.
    settings: { currency: 'INR', efMonths: 6, termMultiple: 10, healthTarget: null, savingsTarget: 20, emiLimit: 40, highRate: 12, inflation: 6, expectedReturn: 8, reviewDay: 0 },
    budget: [], transactions: [], recurring: [],
    assets: [], snapshots: [], loans: [], policies: [], goals: [],
    baby: {
      dueDate: '', lmp: '', birthDate: '', hospital: '', doctor: '', emergency: '',
      checks: {}, custom: [], bag: {}, bagCustom: [], maternity: {},
      appointments: [], budget: [], names: '', careNotes: '', growth: [], vaccines: [],
    },
    health: { heightCm: null, age: null, sex: 'male', activity: 'light', goal: 'maintain', targetWeight: null, log: [], workoutPlan: {}, workouts: [], meals: {}, grocery: [] },
    habits: [], habitLog: {},
    tasks: [], reviews: { weekly: {}, monthly: {} },
    roadmap: {},
    documents: [], links: [], notes: [],
    growth: { credit: [], goals: [] },
    family: { contacts: [], originals: '', will: 'none', willWhere: '', notes: '' },
    taxYears: [], taxItems: [],
  });

  // ---------- option lists ----------
  const O = PA.opts;
  O.budgetType = [['need', 'Need'], ['want', 'Want'], ['saving', 'Saving / investing']];
  O.assetClass = [['cash', 'Cash & bank'], ['fd', 'Fixed / recurring deposit'], ['retirement', 'EPF / PPF / NPS'], ['debt', 'Debt funds & bonds'], ['equity_mf', 'Equity mutual funds'], ['stocks', 'Stocks'], ['gold', 'Gold'], ['property', 'Property'], ['other', 'Other']];
  O.loanType = [['home', 'Home loan'], ['car', 'Vehicle loan'], ['personal', 'Personal loan'], ['education', 'Education loan'], ['card', 'Credit card'], ['gold', 'Gold loan'], ['family', 'Family / friends'], ['other', 'Other']];
  O.policyType = [['term', 'Term life'], ['life', 'Other life (endowment, ULIP)'], ['health', 'Health'], ['accident', 'Personal accident'], ['critical', 'Critical illness'], ['motor', 'Vehicle'], ['home', 'Home'], ['other', 'Other']];
  O.freq = [['yearly', 'Yearly'], ['half', 'Half-yearly'], ['quarterly', 'Quarterly'], ['monthly', 'Monthly'], ['single', 'One-time']];
  O.goalCat = [['emergency', 'Emergency fund'], ['baby', 'Baby'], ['education', 'Child education'], ['home', 'Home'], ['retirement', 'Retirement'], ['vehicle', 'Vehicle'], ['travel', 'Travel'], ['other', 'Other']];
  O.area = [['money', 'Money'], ['baby', 'Baby'], ['health', 'Health'], ['home', 'Home'], ['work', 'Work'], ['other', 'Other']];
  O.apptType = [['visit', 'Doctor visit'], ['scan', 'Scan'], ['test', 'Test'], ['vaccine', 'Vaccine'], ['class', 'Class'], ['other', 'Other']];
  O.babyGroup = [['delivery', 'Delivery & hospital'], ['medical', 'Tests, scans, medicines'], ['gear', 'Gear & furniture'], ['care', 'Clothes & daily care'], ['after', 'After birth'], ['other', 'Other']];
  O.docCat = [['identity', 'Identity papers'], ['insurance', 'Insurance'], ['money', 'Bank, tax & investments'], ['property', 'Home & property'], ['medical', 'Medical & pregnancy'], ['family', 'Family & legal'], ['vehicle', 'Vehicle'], ['other', 'Other']];
  O.docStatus = [['have', 'Have it'], ['find', 'Need to find'], ['apply', 'Need to apply'], ['renew', 'Need to renew']];
  O.linkCat = [['money', 'Money & tax'], ['invest', 'Investments'], ['insurance', 'Insurance'], ['baby', 'Baby & health'], ['docs', 'Documents & ID'], ['work', 'Work'], ['other', 'Other']];
  O.sex = [['male', 'Male'], ['female', 'Female']];
  O.activity = [['sedentary', 'Mostly sitting'], ['light', 'Light: 1–3 workouts a week'], ['moderate', 'Moderate: 3–5 workouts a week'], ['active', 'Very active: 6–7 workouts a week']];
  O.bodyGoal = [['lose', 'Lose weight'], ['maintain', 'Maintain'], ['gain', 'Gain weight']];
  O.growthKind = [['skill', 'Skill'], ['cert', 'Certification'], ['role', 'Role / promotion'], ['income', 'Income'], ['side', 'Side project'], ['profile', 'Resume / profile']];
  O.progress = [['todo', 'Not started'], ['doing', 'In progress'], ['done', 'Done']];
  O.will = [['none', 'No will yet'], ['drafting', 'Being written'], ['done', 'Signed'], ['registered', 'Signed and registered']];
  O.currency = [['INR', 'INR ₹'], ['USD', 'USD $'], ['EUR', 'EUR €'], ['GBP', 'GBP £'], ['AED', 'AED'], ['SGD', 'SGD'], ['AUD', 'AUD'], ['CAD', 'CAD']];

  // ---------- schema upgrades ----------
  // Runs on every load before defaults are filled in. Must be deterministic (no random ids,
  // no "now"), so two devices that upgrade the same data on their own end up equal.
  PA.docCatGuess = function (name) {
    const n = String(name || '').toLowerCase();
    if (/aadhaar|aadhar|\bpan\b|passport|voter|driving licen/.test(n)) return 'identity';
    if (/insurance|policy/.test(n)) return 'insurance';
    if (/\brc\b|vehicle/.test(n)) return 'vehicle';
    if (/bank|investment|salary|form 16|tax|statement/.test(n)) return 'money';
    if (/property|rent|sale deed|agreement|home loan/.test(n)) return 'property';
    if (/medical|pregnan|prescription|report|scan/.test(n)) return 'medical';
    if (/marriage|will|birth certificate/.test(n)) return 'family';
    return 'other';
  };
  PA.lifeMigrate = function (doc) {
    if ((Number(doc.version) || 1) < 2) {
      // v2: snapshots get ids; documents get a category and a list of attached files.
      const snaps = Array.isArray(doc.snapshots) ? doc.snapshots.filter((s) => s && typeof s === 'object') : [];
      const used = new Set(snaps.map((s) => s.id).filter(Boolean));
      snaps.forEach((s, i) => {
        if (s.id) return;
        let id = 'snap-' + (s.month || 'row' + i);
        if (used.has(id)) id += '-' + i;
        used.add(id);
        s.id = id;
      });
      (Array.isArray(doc.documents) ? doc.documents : []).forEach((x) => {
        if (!x || typeof x !== 'object') return;
        if (!x.cat) x.cat = PA.docCatGuess(x.name);
        if (!Array.isArray(x.files)) x.files = [];
      });
      doc.version = 2;
    }
    return doc;
  };

  // ---------- starter content (added only when the user asks) ----------
  const S = PA.seed;
  S.budget = [
    ['Rent / home EMI', 'need'], ['Groceries', 'need'], ['Electricity, water, gas', 'need'], ['Phone & internet', 'need'],
    ['Transport & fuel', 'need'], ['Medical & pregnancy care', 'need'], ['Insurance premiums', 'need'], ['Loan EMIs', 'need'],
    ['Household help', 'need'], ['Family support', 'need'],
    ['Eating out', 'want'], ['Shopping', 'want'], ['Subscriptions & entertainment', 'want'], ['Travel', 'want'], ['Miscellaneous', 'want'],
    ['Emergency fund', 'saving'], ['Baby fund', 'saving'], ['Long-term investing', 'saving'],
  ];
  S.habits = ['Walk 8,000 steps', 'Workout or stretch 30 minutes', 'Drink 3 litres of water', 'Sleep 7 hours', 'No sugary drinks', '15 minutes of reading or learning'];
  S.babyBudget = [
    ['Hospital delivery bill', 'delivery'], ['Scans and tests', 'medical'], ['Medicines and supplements', 'medical'],
    ['Cot and bedding', 'gear'], ['Car seat or carrier', 'gear'], ['Stroller', 'gear'],
    ['Clothes and swaddles', 'care'], ['Diapers and wipes (first 3 months)', 'care'], ['Feeding essentials', 'care'],
    ['Vaccinations (first year)', 'after'], ['Help at home (first 2 months)', 'after'],
  ];
  S.documents = [
    'Aadhaar cards (both)', 'PAN cards (both)', 'Passports', 'Marriage certificate', 'Bank accounts and nominee details',
    'Health insurance policy and cards', 'Term insurance policy', 'Vehicle RC and insurance', 'Rent agreement / property papers',
    'Salary slips and Form 16', 'Investment statements', 'Pregnancy medical file', 'Birth certificate (after birth)', 'Will',
  ];
  S.links = [
    ['Income Tax e-filing', 'https://www.incometax.gov.in', 'money'],
    ['EPFO', 'https://www.epfindia.gov.in', 'money'],
    ['CIBIL credit report', 'https://www.cibil.com', 'money'],
    ['MF Central (all mutual funds)', 'https://www.mfcentral.com', 'invest'],
    ['AMFI', 'https://www.amfiindia.com', 'invest'],
    ['SEBI investor site', 'https://investor.sebi.gov.in', 'invest'],
    ['RBI Retail Direct', 'https://rbiretaildirect.org.in', 'invest'],
    ['IRDAI Bima Bharosa (insurance complaints)', 'https://bimabharosa.irdai.gov.in', 'insurance'],
    ['DigiLocker', 'https://www.digilocker.gov.in', 'docs'],
    ['UIDAI (Aadhaar)', 'https://uidai.gov.in', 'docs'],
    ['Birth registration (CRS)', 'https://crsorgi.gov.in', 'baby'],
  ];

  // ---------- checklists ----------
  const it = (id, text, hint) => ({ id, text, hint });
  S.babyPhases = [
    { id: 'now', label: 'Get set up', items: [
      it('b-doc', 'Choose the doctor and hospital for delivery'),
      it('b-cost', 'Ask the hospital for a cost estimate', 'Normal and C-section, by room type'),
      it('b-ins', 'Check the health policy for maternity cover', 'The full list is on the Insurance page'),
      it('b-leave', 'Read both employers’ leave policies', 'Paternity leave for you, maternity leave for her'),
      it('b-fund', 'Create a baby fund goal for delivery and first-year costs'),
      it('b-file', 'Keep all reports and prescriptions in one folder, paper and phone'),
      it('b-contacts', 'Save doctor, hospital emergency and ambulance numbers on both phones'),
    ] },
    { id: 't1', label: 'Weeks 1–13', items: [
      it('t1-visit', 'First antenatal visit done; follow the doctor’s test list'),
      it('t1-supp', 'Supplements started as prescribed'),
      it('t1-scan', 'Ask about the first-trimester scan', 'Commonly done around weeks 11–14'),
      it('t1-diet', 'Ask the doctor about diet, foods to avoid and safe exercise'),
      it('t1-tell', 'Decide when to tell family and employers'),
    ] },
    { id: 't2', label: 'Weeks 14–27', items: [
      it('t2-anomaly', 'Ask about the anomaly scan', 'Commonly done around weeks 18–22'),
      it('t2-glucose', 'Ask about the glucose test', 'Commonly done around weeks 24–28'),
      it('t2-vacc', 'Ask which vaccines are due during pregnancy'),
      it('t2-register', 'Register at the delivery hospital'),
      it('t2-class', 'Join an antenatal class together'),
      it('t2-shop', 'Start the baby shopping list and budget'),
      it('t2-hr', 'Tell HR the expected dates and plan the work handover'),
      it('t2-help', 'Plan who will help at home after delivery'),
    ] },
    { id: 't3', label: 'Weeks 28–40', items: [
      it('t3-bag', 'Hospital bag packed by week 35'),
      it('t3-route', 'Plan the route and transport to the hospital, day and night'),
      it('t3-cashless', 'Ask the insurance desk about cashless pre-authorisation'),
      it('t3-docs', 'Documents folder ready', 'IDs, insurance card, hospital file, reports'),
      it('t3-ped', 'Shortlist a paediatrician'),
      it('t3-signs', 'Ask the doctor about tracking baby movements and warning signs'),
      it('t3-plan', 'Discuss the birth plan and who stays at the hospital'),
      it('t3-cash', 'Keep cash and a card ready for hospital deposits'),
      it('t3-home', 'Cot, car seat or carrier, and first-month essentials ready'),
      it('t3-leave', 'Apply for leave'),
    ] },
    { id: 'after', label: 'After birth', items: [
      it('a-cert', 'Register the birth and get the birth certificate', 'In India, registration is due within 21 days'),
      it('a-ins', 'Add the baby to health insurance', 'Check the policy for its time limit'),
      it('a-vacc', 'Get the vaccination card and follow the paediatrician’s schedule'),
      it('a-aadhaar', 'Apply for the baby’s Aadhaar'),
      it('a-nominee', 'Update nominees and family details at employers, banks and insurers'),
      it('a-cover', 'Review life cover now that there is a dependent'),
      it('a-goal', 'Set a child education goal and start a monthly amount'),
      it('a-will', 'Write or update the will and name a guardian'),
      it('a-mother', 'Book the mother’s postnatal check-up'),
      it('a-rest', 'Share night duties and plan rest for both of you'),
    ] },
  ];
  // Tax papers (A7.8): what people usually collect for the employer and the return. A
  // record-keeping list only; it says nothing about which regime or deduction to use.
  S.taxPapers = [
    ['salary', 'Salary certificate (Form 16) and salary slips'],
    ['interest', 'Interest certificates: savings, fixed deposits, recurring deposits'],
    ['premium', 'Insurance premium receipts'],
    ['rent', 'Rent receipts and the landlord’s details'],
    ['donation', 'Donation receipts'],
    ['homeloan', 'Home loan interest and principal certificate'],
    ['invest', 'Investment proofs and statements (funds, PPF, NPS, shares)'],
    ['form26as', 'Annual statement from the tax portal (26AS / AIS)'],
  ];
  S.hospitalBag = [
    { title: 'For the mother', items: [
      it('hb-m1', 'Front-open nightwear or gowns'), it('hb-m2', 'Maternity pads'), it('hb-m3', 'Nursing bras and breast pads'),
      it('hb-m4', 'Toiletries, towel, lip balm'), it('hb-m5', 'Slippers and socks'), it('hb-m6', 'Going-home outfit'),
      it('hb-m7', 'Phone charger with a long cable'), it('hb-m8', 'Snacks and a water bottle'),
    ] },
    { title: 'For the baby', items: [
      it('hb-b1', '4–6 cotton onesies or jhablas'), it('hb-b2', 'Caps, mittens, socks'), it('hb-b3', 'Swaddle cloths and a blanket'),
      it('hb-b4', 'Newborn diapers and wipes'), it('hb-b5', 'Going-home outfit'), it('hb-b6', 'Car seat or carrier, if using one'),
    ] },
    { title: 'For you', items: [
      it('hb-p1', 'Change of clothes'), it('hb-p2', 'Snacks'), it('hb-p3', 'Power bank'), it('hb-p4', 'List of people to call'),
    ] },
    { title: 'Documents and money', items: [
      it('hb-d1', 'ID proofs of both parents'), it('hb-d2', 'Health insurance card and policy copy'),
      it('hb-d3', 'Hospital registration file'), it('hb-d4', 'All scan and test reports'), it('hb-d5', 'Cash and cards'),
    ] },
  ];
  S.maternity = [
    it('m-wait', 'Maternity waiting period is over, or the end date is noted'),
    it('m-limit', 'Maternity limit known for normal and C-section delivery'),
    it('m-newborn', 'Newborn cover checked', 'From day 1, or after how many days'),
    it('m-network', 'The chosen hospital is in the cashless network'),
    it('m-room', 'Room rent limit and co-pay understood'),
    it('m-prepost', 'Pre- and post-natal expenses: covered or not'),
    it('m-employer', 'Employer group policy checked for maternity benefit'),
    it('m-claim', 'Claim steps, documents needed and helpline number saved'),
  ];
  S.weeklyReview = [
    it('w-spend', 'Log this week’s spending'),
    it('w-tasks', 'Clear or re-date overdue tasks'),
    it('w-dates', 'Check next week’s appointments, bills and renewals'),
    it('w-health', 'Log weight and look at the habit grid'),
    it('w-her', 'Ask her what she needs this week'),
    it('w-three', 'Pick the three most important things for next week'),
  ];
  S.monthlyReview = [
    it('mo-budget', 'Compare spending with the budget and adjust next month'),
    it('mo-snapshot', 'Save the net worth snapshot'),
    it('mo-loans', 'Update loan balances'),
    it('mo-invest', 'Check that monthly investments went through'),
    it('mo-goals', 'Update the saved amount on each goal'),
    it('mo-renew', 'Check premiums and renewals for the next 60 days'),
    it('mo-baby', 'Update the baby budget: estimate against actual'),
    it('mo-roadmap', 'Tick off roadmap steps and choose the next one'),
  ];

  // ---------- roadmap ----------
  // A step with auto() ticks itself from the data. auto() returning null means "tick by hand".
  const hasGoal = (d, cat) => d.goals.some((g) => g.cat === cat);
  const hasPolicy = (d, type) => d.policies.some((p) => p.type === type);
  const efHint = (d) => { const m = C.efMonths(d); return m == null ? 'Mark the accounts that hold it on the Net worth page' : PA.fix(m) + ' months saved so far'; };

  S.roadmap = [
    { id: 's1', title: 'Know your numbers', why: 'You cannot plan what you have not measured. This stage is only data entry.', steps: [
      { id: 'income', page: 'settings', text: 'Enter monthly take-home income', auto: (d) => C.income(d) > 0 },
      { id: 'budget', page: 'money', text: 'Set a monthly budget', auto: (d) => d.budget.some((b) => num(b.planned) > 0) },
      { id: 'assets', page: 'networth', text: 'List what you own: bank balances, deposits, EPF, investments', auto: (d) => d.assets.length > 0 },
      { id: 'debtListed', page: 'loans', text: 'List every loan and card balance, or tick this if there are none', auto: (d) => (d.loans.length > 0 ? true : null) },
      { id: 'track', page: 'money', text: 'Log spending for a full month',
        auto: (d) => { const ds = d.transactions.map((t) => t.date).filter(Boolean).sort(); return ds.length >= 20 && PA.daysUntil(ds[ds.length - 1]) - PA.daysUntil(ds[0]) >= 27; },
        hint: (d) => d.transactions.length + ' entries logged' },
    ] },
    { id: 's2', title: 'Build the safety net', why: 'Insurance and an emergency fund come before investing, because one hospital bill or job gap can undo years of saving.', steps: [
      { id: 'health', page: 'insurance', text: 'Health insurance active for both of you', auto: (d) => hasPolicy(d, 'health') },
      { id: 'maternity', page: 'insurance', text: 'Maternity and newborn cover checked in the policy',
        auto: (d) => { const p = PA.checkProgress(S.maternity, d.baby.maternity); return p.done === p.total; },
        hint: (d) => { const p = PA.checkProgress(S.maternity, d.baby.maternity); return p.done + ' of ' + p.total + ' checks done'; } },
      { id: 'term', page: 'insurance', text: 'Term life insurance in place', auto: (d) => hasPolicy(d, 'term'),
        hint: (d) => (C.lifeTarget(d) ? 'Rule of thumb target: ' + PA.money(C.lifeTarget(d), true) : null) },
      { id: 'ef1', page: 'networth', text: 'Starter emergency fund: 1 month of expenses', auto: (d) => (C.efMonths(d) || 0) >= 1, hint: efHint },
      { id: 'efFull', page: 'networth', text: (d) => 'Full emergency fund: ' + d.settings.efMonths + ' months of expenses',
        auto: (d) => (C.efMonths(d) || 0) >= num(d.settings.efMonths) },
    ] },
    { id: 's3', title: 'Get ready for the baby', why: 'Dates, hospital, money and leave sorted early means the last weeks stay calm.', steps: [
      { id: 'due', page: 'baby', text: 'Add the due date', auto: (d) => !!C.pregnancy(d) },
      { id: 'hospital', page: 'baby', text: 'Choose the hospital and doctor', auto: (d) => !!String(d.baby.hospital || '').trim() },
      { id: 'babyFund', page: 'goals', text: 'Create a baby fund goal', auto: (d) => hasGoal(d, 'baby') },
      { id: 'leave', page: 'baby', text: 'Plan leave for both of you' },
      { id: 'bag', page: 'baby', text: 'Hospital bag packed',
        auto: (d) => { const p = C.bagProgress(d); return p.done >= p.total * 0.9; },
        hint: (d) => { const p = C.bagProgress(d); return p.done + ' of ' + p.total + ' items'; } },
      { id: 'afterBirth', page: 'baby', text: 'After birth: birth certificate, baby added to insurance, Aadhaar applied',
        auto: (d) => ['a-cert', 'a-ins', 'a-aadhaar'].every((k) => d.baby.checks[k]) },
    ] },
    { id: 's4', title: 'Clear costly debt', why: 'Paying off a high-interest loan is a guaranteed saving of that interest.', steps: [
      { id: 'cards', page: 'loans', text: 'Credit cards paid in full every month' },
      { id: 'highRate', page: 'loans', text: (d) => 'No loan above ' + d.settings.highRate + '% interest left',
        auto: (d) => C.loansKnown(d) && !d.loans.some((l) => num(l.outstanding) > 0 && num(l.rate) >= num(d.settings.highRate)),
        hint: (d) => (C.loansKnown(d) ? null : 'List your loans first') },
      { id: 'emi', page: 'loans', text: (d) => 'All EMIs together under ' + d.settings.emiLimit + '% of income',
        auto: (d) => C.income(d) > 0 && C.loansKnown(d) && C.emiTotal(d) / C.income(d) <= num(d.settings.emiLimit) / 100,
        hint: (d) => (C.income(d) > 0 && C.loansKnown(d) ? 'Now at ' + PA.pct(C.emiTotal(d) / C.income(d)) : null) },
    ] },
    { id: 's5', title: 'Save and invest for goals', why: 'Every rupee invested should have a name and a date.', steps: [
      { id: 'goals', page: 'goals', text: 'Write down at least three goals with amount and date', auto: (d) => d.goals.length >= 3, hint: (d) => d.goals.length + ' so far' },
      { id: 'saveRate', page: 'money', text: (d) => 'Save at least ' + d.settings.savingsTarget + '% of income',
        auto: (d) => { const r = C.savingsRate(d); return r != null && r >= num(d.settings.savingsTarget) / 100; },
        hint: (d) => { const r = C.savingsRate(d); return r == null ? null : 'Now at ' + PA.pct(r); } },
      { id: 'automate', page: 'goals', text: 'Automate monthly investing for the day after salary arrives' },
      { id: 'edu', page: 'goals', text: 'Child education goal set', auto: (d) => hasGoal(d, 'education') },
      { id: 'retire', page: 'goals', text: 'Retirement goal set', auto: (d) => hasGoal(d, 'retirement') },
      { id: 'onTrack', page: 'goals', text: 'Every goal funded on track',
        auto: (d) => d.goals.length > 0 && d.goals.every((g) => { const s = C.goal(d, g); return s.onTrack || s.reached; }) },
    ] },
    { id: 's6', title: 'Protect and document', why: 'If something happens to you, your family should be able to find and claim everything.', steps: [
      { id: 'nominees', page: 'vault', text: 'Nominees updated on bank accounts, EPF, insurance and investments' },
      { id: 'docs', page: 'vault', text: 'Documents index filled: 8 or more entries with a location',
        auto: (d) => d.documents.filter((x) => String(x.where || '').trim()).length >= 8,
        hint: (d) => d.documents.filter((x) => String(x.where || '').trim()).length + ' located so far' },
      { id: 'spouse', page: 'vault', text: 'She knows where everything is and how to get to it' },
      { id: 'will', page: 'vault', text: 'Will written, guardian named' },
    ] },
    { id: 's7', title: 'Keep the rhythm', why: 'A plan only works if you look at it. Ten minutes a week, thirty a month.', steps: [
      { id: 'weekly', page: 'planner', text: 'Weekly review done this week', auto: (d) => C.reviewDone(d, 'weekly') },
      { id: 'monthly', page: 'planner', text: 'Monthly money review done this month', auto: (d) => C.reviewDone(d, 'monthly') },
      { id: 'yearly', page: 'insurance', text: 'Once a year: review cover amounts, goals and the will' },
    ] },
  ];
})();
