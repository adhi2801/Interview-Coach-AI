// frontend/src/pages/landing/content.jsx
//
// Landing page content, unchanged from the original page: real sample
// scenarios, the company profiles, the 93-topic knowledge graph example and
// the architecture notes. Kept separate from layout so the page design can
// change without touching the copy.

import React from "react";

export const IDE_SNIPPETS = {
  'Python': (
    <div className="text-slate-300 font-mono text-xs leading-relaxed">
      <span className="text-indigo-400">import</span> redis, time<br /><br />
      <span className="text-indigo-400">def</span> <span className="text-blue-300">rate_limiter</span>(user_id: str, capacity: int, window: int) -&gt; <span className="text-indigo-400">bool</span>:<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe = redis.pipeline()<br />
      &nbsp;&nbsp;&nbsp;&nbsp;now = time.time()<br />
      &nbsp;&nbsp;&nbsp;&nbsp;key = <span className="text-emerald-400">f"rate:&#123;user_id&#125;"</span><br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zadd(key, &#123;now: now&#125;)<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zremrangebyscore(key, 0, now - window)<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zcard(key)<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.expire(key, window)<br />
      &nbsp;&nbsp;&nbsp;&nbsp;results = pipe.execute()<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">return</span> results[2] &lt;= capacity<br />
    </div>
  ),
  'JavaScript': (
    <div className="text-slate-300 font-mono text-xs leading-relaxed">
      <span className="text-indigo-400">import</span> Redis <span className="text-indigo-400">from</span> <span className="text-emerald-400">'ioredis'</span>;<br /><br />
      <span className="text-indigo-400">async function</span> <span className="text-blue-300">rateLimiter</span>(userId, capacity, windowSecs) &#123;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">const</span> now = Date.now();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">const</span> key = <span className="text-emerald-400">`rate:$&#123;userId&#125;`</span>;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">const</span> pipe = redis.pipeline();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zadd(key, now, now);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zremrangebyscore(key, 0, now - (windowSecs * 1000));<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zcard(key);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.expire(key, windowSecs);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">const</span> results = <span className="text-indigo-400">await</span> pipe.exec();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">return</span> results[2][1] &lt;= capacity;<br />
      &#125;<br />
    </div>
  ),
  'C++': (
    <div className="text-slate-300 font-mono text-xs leading-relaxed">
      <span className="text-indigo-400">#include</span> <span className="text-emerald-400">&lt;sw/redis++/redis++.h&gt;</span><br /><br />
      <span className="text-indigo-400">bool</span> <span className="text-blue-300">rateLimiter</span>(<span className="text-indigo-400">const</span> std::string&amp; userId, <span className="text-indigo-400">int</span> capacity, <span className="text-indigo-400">int</span> window) &#123;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">auto</span> now = std::chrono::system_clock::now().time_since_epoch().count();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">auto</span> key = <span className="text-emerald-400">"rate:"</span> + userId;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">auto</span> pipe = redis.pipeline();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zadd(key, std::to_string(now), now);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zremrangebyscore(key, 0, now - window);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zcard(key);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.expire(key, window);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">auto</span> replies = pipe.exec();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">return</span> replies.get&lt;<span className="text-indigo-400">long long</span>&gt;(2) &lt;= capacity;<br />
      &#125;<br />
    </div>
  ),
  'Java': (
    <div className="text-slate-300 font-mono text-xs leading-relaxed">
      <span className="text-indigo-400">import</span> redis.clients.jedis.Jedis;<br />
      <span className="text-indigo-400">import</span> redis.clients.jedis.Pipeline;<br /><br />
      <span className="text-indigo-400">public boolean</span> <span className="text-blue-300">rateLimiter</span>(String userId, <span className="text-indigo-400">int</span> capacity, <span className="text-indigo-400">int</span> window) &#123;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">long</span> now = System.currentTimeMillis();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;String key = <span className="text-emerald-400">"rate:"</span> + userId;<br />
      &nbsp;&nbsp;&nbsp;&nbsp;Pipeline pipe = jedis.pipelined();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zadd(key, now, String.valueOf(now));<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.zremrangeByScore(key, 0, now - (window * 1000));<br />
      &nbsp;&nbsp;&nbsp;&nbsp;Response&lt;Long&gt; count = pipe.zcard(key);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.expire(key, window);<br />
      &nbsp;&nbsp;&nbsp;&nbsp;pipe.sync();<br />
      &nbsp;&nbsp;&nbsp;&nbsp;<span className="text-indigo-400">return</span> count.get() &lt;= capacity;<br />
      &#125;<br />
    </div>
  )
};

export const DEMO_KEYS = ['google', 'meta', 'amazon', 'microsoft', 'apple', 'netflix', 'startup'];

export const LIVE_DEMO_QUESTIONS = {
  google: "Design a rate limiter for an API that takes bursts of a million requests a second across five regions. How do the limits stay roughly right when one region is cut off from the rest?",
  meta: "A celebrity goes live and five million people start sending reactions. Design how those reactions reach every viewer within a second, without melting the broadcaster's shard.",
  amazon: "Checkout traffic jumps twentyfold in the first minute of Prime Day, and then a region fails. How do you make sure nobody loses the cart they were about to pay for?",
  microsoft: "Two people edit the same paragraph of a shared document on a plane, then land and reconnect. Walk through how their edits merge, and what each of them sees.",
  apple: "Collect usage statistics from millions of phones without any single person's data being readable on the server. What do you compute on the device, and what do you send?",
  netflix: "A whole cloud region goes dark at 9 pm on a Friday. Walk through what happens to the people who were halfway through an episode, second by second.",
  startup: "You're the only backend engineer. Design a multi-tenant SaaS billing system — subscriptions, usage metering, payment integration, and idempotent payment retries — that you can ship in two weeks."
};

export const SCORE_DIMENSIONS = [
  { label: 'Technical Accuracy', color: 'text-indigo-300 bg-indigo-500/10 border-indigo-500/20' },
  { label: 'Problem Solving', color: 'text-emerald-300 bg-emerald-500/10 border-emerald-500/20' },
  { label: 'Communication', color: 'text-amber-300 bg-amber-500/10 border-amber-500/20' },
  { label: 'Culture Fit', color: 'text-pink-300 bg-pink-500/10 border-pink-500/20' },
  { label: 'Confidence', color: 'text-sky-300 bg-sky-500/10 border-sky-500/20' },
];

// Mirrors the real InterviewRoom's actual fields — category tag, context,
// constraints, ask — rather than inventing a separate landing-page-only
// shape. No score/telemetry data here on purpose: a real session never
// shows scores before an answer is submitted, so this preview doesn't either.
export const COMPANY_SIM_DATA = {
  google: {
    badge: "GOOGLE",
    badgeColor: "bg-blue-500/10 text-blue-400 border-blue-500/20",
    role: "Distributed Systems Eng · L5",
    persona: "Socratic",
    category: "System Design",
    context: "Your public API takes bursts of a million requests a second across five regions, and every customer has a per-second quota.",
    constraints: [
      "The check may add at most 5 ms at p99",
      "Memory per node stays flat as customers grow",
      "A cut-off region must keep serving its customers",
    ],
    ask: "How do the regions share what each customer has used, and how wrong can a limit be while they disagree?"
  },
  meta: {
    badge: "META",
    badgeColor: "bg-blue-600/10 text-blue-300 border-blue-600/20",
    role: "Infrastructure Eng · L5",
    persona: "Standard",
    category: "System Design",
    context: "A celebrity goes live on Instagram and five million viewers start tapping reactions at once.",
    constraints: [
      "Reactions reach viewers within one second",
      "A first version ships in six weeks",
      "One stream can be a thousand times busier than the average",
    ],
    ask: "Design the fan-out. Where does it break first, and how do you spread the connections so one hot stream can't take the others down?"
  },
  amazon: {
    badge: "AMAZON",
    badgeColor: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    role: "Backend Engineer · L5",
    persona: "Hostile",
    category: "System Design",
    context: "Checkout traffic jumps twentyfold in the first minute of Prime Day.",
    constraints: [
      "Taking the order matters more than an exact stock count",
      "Inventory can be down for minutes at a time",
      "You own the decision; there is no time to escalate",
    ],
    ask: "A region fails mid-sale. How do you make sure nobody loses the cart they were about to pay for?"
  },
  microsoft: {
    badge: "MICROSOFT",
    badgeColor: "bg-sky-500/10 text-sky-300 border-sky-500/20",
    role: "Systems Architect · L5",
    persona: "Exhausted",
    category: "System Design",
    context: "Your company's document editor is adding offline editing for its biggest enterprise customers.",
    constraints: [
      "Edits made offline must merge without a merge dialog",
      "Old clients keep opening the same files",
      "No one's typing is ever silently dropped",
    ],
    ask: "Two people edit the same paragraph offline, then reconnect at the same moment. Walk me through the merge and what each of them sees."
  },
  apple: {
    badge: "APPLE",
    badgeColor: "bg-slate-400/10 text-slate-300 border-slate-400/20",
    role: "Low-Level Engineer · L5",
    persona: "Standard",
    category: "Security",
    context: "You need usage statistics from millions of phones, and privacy is the product.",
    constraints: [
      "No single person's data is ever readable on the server",
      "The background job stays under 50 MB of memory",
      "Syncing never shows up as battery drain",
    ],
    ask: "What do you compute on the device, what do you send, and how do you prove the server learns nothing about one person?"
  },
  netflix: {
    badge: "NETFLIX",
    badgeColor: "bg-rose-500/10 text-rose-400 border-rose-500/20",
    role: "SRE / Cloud Architect · L5",
    persona: "Socratic",
    category: "System Design",
    context: "Streaming runs from three cloud regions, and any one of them can fail without warning.",
    constraints: [
      "Most video bytes come from caches near the viewer",
      "Region failures are rehearsed every week",
      "Nobody gets paged to move traffic by hand",
    ],
    ask: "A region goes dark at 9 pm on a Friday. Walk through what happens to people halfway through an episode, second by second."
  },
  startup: {
    badge: "STARTUP",
    badgeColor: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    role: "Founding Engineer · Tech Lead",
    persona: "Standard",
    category: "Machine Learning",
    context: "Three days before launch, your fraud model's precision drops from 0.91 to 0.78 on last week's data.",
    constraints: [
      "There is no budget left for a full retrain",
      "The launch date is fixed by a partner contract",
      "The founders are not technical",
    ],
    ask: "What do you check first, what do you ship on launch day, and what exactly do you tell the founders?"
  }
};

// Approximate bands, mapped from the real backend ROLE_ELO_BANDS by
// seniority tier — these landing-page role titles don't have exact
// matches in ROLE_ELO_BANDS (which is keyed to the actual /roles
// dropdown values), so this is a best-fit approximation by level,
// not a precise per-role lookup. Labeled "Approx." in the UI for
// that reason.
// Approximate bands, mapped from the real backend ROLE_ELO_BANDS by
// seniority level number (e.g. "L5" → the Staff Band, 1200–1399) — a
// consistent rule applied to every role below that has an explicit
// level. "startup" is intentionally null: the Founding Engineer role
// has no L-number, so there's nothing for this rule to map from —
// showing a number there would be invented, not derived.
export const SIM_ELO_BANDS = {
  google: "1200–1399",
  meta: "1200–1399",
  amazon: "1200–1399",
  microsoft: "1400–1599",
  apple: "1200–1399",
  netflix: "1200–1399",
  startup: null,
};


export const ARCHITECTURE_CARDS = [
  { title: "FastAPI Backend", desc: "Async Python API handling session orchestration, ELO computation, and the scoring pipeline.", tag: "Python", color: "text-emerald-400 bg-emerald-500/10 border-emerald-500/20" },
  { title: "Claude — Question & Scoring", desc: "Claude generates every scenario, Socratic follow-up, and 5-dimension score.", tag: "Claude API", color: "text-amber-400 bg-amber-500/10 border-amber-500/20" },
  { title: "Custom RAG & Graph", desc: "Cosine similarity retrieval runs in-process in Python against PostgreSQL — no vector database.", tag: "PostgreSQL + cosine similarity", color: "text-indigo-400 bg-indigo-500/10 border-indigo-500/20" },
  { title: "Judge0 Execution", desc: "Coding problems are generated, then actually executed against hidden test cases in an isolated sandbox before being trusted.", tag: "Judge0 CE", color: "text-rose-400 bg-rose-500/10 border-rose-500/20" },
  { title: "Voice Telemetry", desc: "Recordings go over a WebSocket, are transcribed with Whisper on the server, then checked for pace and filler words.", tag: "WebSockets", color: "text-blue-400 bg-blue-500/10 border-blue-500/20" },
  { title: "Auth & Security", desc: "Sessions, ELO history, and profiles stored per-user. JWT tokens, bcrypt password hashing.", tag: "JWT + bcrypt", color: "text-slate-300 bg-white/5 border-white/10" }
];

// The 93 topics of the real prerequisite graph, exactly as seeded by
// backend/seed_topics.py (names and categories). Statuses are illustrative
// example data for the landing page, not a real user's progress.
export const KNOWLEDGE_CATEGORIES = [
  {
    title: 'Foundations',
    nodes: [
      { name: 'Control Flow', status: 'passed' }, { name: 'Functions', status: 'passed' }, { name: 'Variables & Types', status: 'passed' },
      { name: 'Complexity Analysis', status: 'passed' }, { name: 'Pointers & References', status: 'passed' }, { name: 'Recursion', status: 'passed' },
    ]
  },
  {
    title: 'Data Structures',
    nodes: [
      { name: 'Arrays', status: 'passed' }, { name: 'Queues', status: 'passed' }, { name: 'Stacks', status: 'passed' },
      { name: 'Linked Lists', status: 'passed' }, { name: 'Binary Trees', status: 'passed' }, { name: 'Hash Maps', status: 'passed' },
      { name: 'Binary Search Trees', status: 'passed' }, { name: 'Graphs', status: 'passed' }, { name: 'Heaps', status: 'passed' },
      { name: 'Priority Queue', status: 'passed' }, { name: 'Tries', status: 'passed' }, { name: 'Union Find', status: 'passed' },
      { name: 'Balanced Trees', status: 'locked' }, { name: 'Segment Trees', status: 'locked' },
    ]
  },
  {
    title: 'Algorithms',
    nodes: [
      { name: 'Binary Search', status: 'passed' }, { name: 'Sorting', status: 'passed' }, { name: 'Two Pointers', status: 'passed' },
      { name: 'Bit Manipulation', status: 'gap' }, { name: 'Hashing', status: 'passed' }, { name: 'Sliding Window', status: 'gap' },
      { name: 'Graph Traversal', status: 'passed' }, { name: 'Greedy Algorithms', status: 'passed' }, { name: 'Backtracking', status: 'gap' },
      { name: 'Topological Sort', status: 'passed' }, { name: 'Dijkstra', status: 'locked' }, { name: 'Dynamic Programming', status: 'gap' },
    ]
  },
  {
    title: 'System Design',
    nodes: [
      { name: 'Caching', status: 'passed' }, { name: 'API Gateway', status: 'passed' }, { name: 'CDN', status: 'passed' },
      { name: 'Message Queues', status: 'gap' }, { name: 'Rate Limiting', status: 'passed' }, { name: 'Event-Driven Architecture', status: 'locked' },
      { name: 'Microservices', status: 'locked' }, { name: 'Scalability', status: 'locked' }, { name: 'Consistency Models', status: 'gap' },
      { name: 'Disaster Recovery', status: 'locked' }, { name: 'Distributed Systems', status: 'gap' }, { name: 'Consensus', status: 'locked' },
    ]
  },
  {
    title: 'Databases',
    nodes: [
      { name: 'SQL', status: 'passed' }, { name: 'Indexing', status: 'gap' }, { name: 'Normalization', status: 'passed' },
      { name: 'NoSQL', status: 'passed' }, { name: 'Transactions', status: 'gap' }, { name: 'Replication', status: 'locked' },
      { name: 'Sharding', status: 'locked' },
    ]
  },
  {
    title: 'Networking',
    nodes: [
      { name: 'DNS', status: 'passed' }, { name: 'Networking', status: 'passed' }, { name: 'REST APIs', status: 'passed' },
      { name: 'Load Balancing', status: 'gap' }, { name: 'WebSockets', status: 'passed' }, { name: 'gRPC', status: 'locked' },
    ]
  },
  {
    title: 'Operating Systems',
    nodes: [
      { name: 'Processes & Threads', status: 'locked' }, { name: 'Concurrency', status: 'locked' }, { name: 'Locks', status: 'gap' },
      { name: 'Memory Management', status: 'gap' }, { name: 'Scheduling', status: 'passed' }, { name: 'Virtual Memory', status: 'locked' },
    ]
  },
  {
    title: 'Security',
    nodes: [
      { name: 'SQL Injection', status: 'passed' }, { name: 'Authentication', status: 'passed' }, { name: 'Authorization', status: 'passed' },
      { name: 'JWT Tokens', status: 'passed' }, { name: 'Encryption', status: 'passed' }, { name: 'OAuth', status: 'passed' },
    ]
  },
  {
    title: 'Software Design',
    nodes: [
      { name: 'OOP', status: 'passed' }, { name: 'SOLID Principles', status: 'passed' }, { name: 'Dependency Injection', status: 'passed' },
      { name: 'Design Patterns', status: 'passed' },
    ]
  },
  {
    title: 'Machine Learning',
    nodes: [
      { name: 'Calculus', status: 'locked' }, { name: 'Linear Algebra', status: 'locked' }, { name: 'Statistics', status: 'locked' },
      { name: 'ML Basics', status: 'locked' }, { name: 'Model Evaluation', status: 'locked' }, { name: 'Overfitting', status: 'locked' },
      { name: 'Embeddings', status: 'locked' }, { name: 'Gradient Descent', status: 'locked' }, { name: 'Neural Networks', status: 'locked' },
      { name: 'Attention Mechanism', status: 'locked' }, { name: 'CNNs', status: 'locked' }, { name: 'RNNs', status: 'locked' },
      { name: 'Transformers', status: 'locked' },
    ]
  },
  {
    title: 'Behavioral',
    nodes: [
      { name: 'Behavioral Storytelling', status: 'passed' }, { name: 'Communication', status: 'passed' }, { name: 'Growth Mindset', status: 'passed' },
      { name: 'Conflict Resolution', status: 'passed' }, { name: 'Ownership', status: 'gap' }, { name: 'Decision Making', status: 'gap' },
      { name: 'Leadership', status: 'passed' },
    ]
  },
];

export const TOTAL_KG_NODES = KNOWLEDGE_CATEGORIES.reduce((sum, cat) => sum + cat.nodes.length, 0);
