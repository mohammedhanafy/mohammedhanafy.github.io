export const person = {
  name: 'Mohamed Hanafy',
  role: 'Senior backend engineer',
  place: 'Cairo, Egypt',
  email: 'mohammedhanafy321@gmail.com',
  whatsapp: 'https://wa.me/201149978536',
  linkedin: 'https://www.linkedin.com/in/mohamed-hanafy-048280171/',
  github: 'https://github.com/mohammedhanafy',
};

export const outcomes = [
  { figure: '62%', what: 'better hotel search performance', how: 'I reworked the search and retrieval pipeline, kept results consistent and removed duplicate hotel listings.' },
  { figure: '36%', what: 'higher hotel booking rate in H1 2026', how: 'This came out of the Hotel Squad Revamp, which I led.' },
  { figure: '17%', what: 'fewer supplier integration errors', how: 'Suppliers fail. I improved the integration workflows and the way we handle those failures.' },
  { figure: '10 min', what: 'or less to start recovering a failed booking', how: 'Better logging and automatic Slack alerts let Operations call the customer before the reservation is lost.' },
];

export const live = [
  { name: 'Curans', shot: '/work/curans.webp', url: 'https://curans.org', what: 'Medical simulation where students practise on virtual patients, with OpenAI and Azure features, voice transcription and subscriptions.' },
  { name: 'Weyanna', shot: '/work/weyanna.webp', url: 'https://www.weyanna.com', what: 'E-commerce platform with vendor and dropshipper dashboards, personal shop pages, KNET payments and APIs for mobile and tracking.' },
  { name: 'Seen Content', shot: '/work/seen-content.webp', url: 'https://www.seencontent.com', what: 'Stock content marketplace with seller uploads, subscriptions, automatic watermarking, CDN delivery and revenue sharing.' },
  { name: 'Eldahan', shot: '/work/eldahan.webp', url: 'https://www.eldahan.com', what: 'Food ordering for one of Egypt’s largest restaurant brands, with online payment through Paymob.' },
  { name: 'EISAC Automation', shot: '/work/eisac.webp', url: 'https://eisac-automation.com', what: 'E-commerce platform with an admin dashboard and Paymob payments.' },
  { name: 'EGEC', shot: '/work/egec.webp', url: 'https://egecmena.com', what: 'Educational consultancy platform with a full CRM behind it.' },
];

export const builds = [
  { name: 'Raft key-value store', stack: 'Node.js', what: 'Leader election, log replication and majority commit over HTTP, written from scratch to learn the algorithm. The log is held in memory.' },
  { name: 'Idempotent payments', stack: 'TypeScript, PostgreSQL', what: 'Charges once however often a client retries. A unique constraint is the source of truth, and the cache is only a shortcut.' },
  { name: 'Rate limiter', stack: 'TypeScript, Redis', what: 'Token bucket and sliding window with atomic Lua scripts. It falls back to local memory when Redis goes away.' },
  { name: 'Conflict resolution', stack: 'TypeScript', what: 'CRDTs, operational transformation and a local-first sync engine, each converging after concurrent edits.' },
  { name: 'Sharding strategies', stack: 'TypeScript', what: 'Key-range, hash and multi-tenant partitioning compared side by side, with request routing.' },
  { name: 'E-commerce sagas', stack: 'TypeScript, Kafka, PostgreSQL', what: 'Six services with their own databases behind an API gateway. A saga orchestrator undoes finished steps when a later one fails, and an outbox and inbox stop events being lost or handled twice.' },
  { name: 'Ticket booking', stack: 'TypeScript, Redis, Elasticsearch', what: 'Seats are held with atomic Redis locks, so two people can’t buy the same one. A virtual queue keeps busy sales fair.' },
  { name: 'URL shortener', stack: 'TypeScript, PostgreSQL, ClickHouse', what: 'Links are spread over shards with a consistent hash ring and quorum reads and writes. Clicks go to ClickHouse for analytics.' },
  { name: 'News feed', stack: 'TypeScript, Redis, PostgreSQL', what: 'New posts are pushed to followers’ cached feeds. Accounts with a huge following are read on demand, so one post can’t flood the queue.' },
];

export const jobs = [
  { title: 'Senior Software Engineer', at: 'FlyAkeed, Riyadh', when: 'Feb 2025 to now', what: 'Backend systems for flight, hotel and car rental bookings on web and mobile. Led the Hotel Squad Revamp.', stack: 'TypeScript, NestJS, MySQL, MongoDB, DynamoDB, Redis, Elasticsearch, GraphQL, AWS' },
  { title: 'Senior Software Engineer', at: 'Chain Reaction, Dubai', when: 'Feb 2023 to Jan 2025', what: 'Websites for the property developer Nakheel, including The View Palm and Palm Monorail. Automated 85% of deployment and kept database queries within 100 ms.', stack: 'PHP, Laravel, MySQL, Docker, AWS, Jenkins' },
  { title: 'Senior Backend Developer', at: 'Icon Creations, Cairo', when: 'Sept 2022 to Feb 2023', what: 'Websites for the Grand Egyptian Museum and The Sovereign Fund of Egypt. Improved estimation accuracy by 25%.', stack: 'PHP, Laravel, MySQL' },
  { title: 'Intermediate Backend Developer', at: 'LoadServ, Cairo', when: 'Aug 2021 to Sept 2022', what: 'The Eldahan ordering site, plus e-invoice and e-receipt systems for tax compliance. Delivery got 20% faster.', stack: 'PHP, Laravel, MySQL' },
  { title: 'Intermediate Backend Developer', at: 'Digital Bond, Cairo', when: 'Jan 2020 to Apr 2021', what: 'More than five client websites, including Zi Sushi and the EGEC platform with its CRM.', stack: 'PHP, Laravel, MySQL' },
  { title: 'Junior Backend Developer', at: 'Egypt Experts, Cairo', when: 'Mar 2018 to Jan 2020', what: 'Adapted GRNconnect’s B2B travel system for the Middle East, launched as Eurovoy.', stack: 'PHP, Laravel, MySQL' },
];

export const tools = [
  ['Languages and frameworks', 'TypeScript, JavaScript, Node.js, NestJS, PHP, Laravel'],
  ['Databases', 'PostgreSQL, MySQL, MongoDB, DynamoDB, Cassandra, ClickHouse, Neo4j'],
  ['Messaging, cache and search', 'Kafka, Redis, Elasticsearch'],
  ['APIs', 'REST, GraphQL, gRPC'],
  ['Infrastructure', 'AWS, Docker, Jenkins, Consul'],
  ['Observability', 'Prometheus, Grafana, Jaeger, Kibana, Logstash'],
];

export const books = [
  ['Designing Data-Intensive Applications, First & Second Edition', 'Martin Kleppmann'],
  ['Database Internals', 'Alex Petrov'],
  ['Software Architecture: The Hard Parts', 'Ford, Richards, Sadalage and Dehghani'],
  ['Building Microservices', 'Sam Newman'],
  ['Learning Domain-Driven Design', 'Vlad Khononov'],
  ['System Design Interview, An Insider’s Guide, Volume 1 & Volume 2', 'Alex Xu and Sahn Lam'],
  ['Designing Web APIs', 'Jin, Sahni and Shevat'],
];
export const courses = [
  ['CMU 15-445/645: Database Systems', 'Andy Pavlo'],
  ['MIT 6.824: Distributed Systems', 'Robert Morris'],
  ['Cambridge: Distributed Systems', 'Martin Kleppmann'],
  ['Fundamentals of Database Engineering', 'Hussein Nasser'],
  ['Fundamentals of Network Engineering', 'Hussein Nasser'],
  ['Fundamentals of Operating Systems', 'Hussein Nasser'],
  ['Architecture of Modern Large Scale Systems', 'Michael Pogrebinsky'],
  ['AWS Certified Developer Associate course', 'Stephane Maarek'],
];

// The LinkedIn series, oldest article first. "See all" goes to the profile.
export const series = [
  {
    name: 'Distributed systems',
    what: 'Why we spread a system over many machines, and which problems no network lets you solve completely.',
    articles: [
      { title: 'Introduction to Distributed Systems', url: 'https://www.linkedin.com/pulse/introduction-distributed-systems-%D9%85%D9%82%D8%AF%D9%85%D8%A9-%D9%81%D9%8A-%D8%A7%D9%84%D8%A3%D9%86%D8%B8%D9%85%D8%A9-%D8%A7%D9%84%D9%85%D9%88%D8%B2%D8%B9%D8%A9-hanafy-mffac/' },
      { title: 'Impossible Problems in Distributed Systems', url: 'https://www.linkedin.com/pulse/impossible-problems-distributed-systems-%D8%A7%D9%84%D9%85%D8%B4%D8%A7%D9%83%D9%84-%D8%A7%D9%84%D9%85%D8%B3%D8%AA%D8%AD%D9%8A%D9%84%D8%A9-hanafy-wcfuf/' },
    ],
  },
  {
    name: 'Database internals',
    what: 'What a database does underneath your tables and queries, starting with how data moves between disk and memory.',
    articles: [
      { title: 'Introduction to Database Systems', url: 'https://www.linkedin.com/pulse/introduction-database-systems-%D9%85%D9%82%D8%AF%D9%85%D8%A9-%D9%81%D9%8A-%D9%82%D9%88%D8%A7%D8%B9%D8%AF-%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA-mohamed-hanafy-pdnif/' },
      { title: 'Database Storage (Part I)', url: 'https://www.linkedin.com/pulse/database-storage-part-i-%D8%AA%D8%AE%D8%B2%D9%8A%D9%86-%D9%82%D9%88%D8%A7%D8%B9%D8%AF-%D8%A7%D9%84%D8%A8%D9%8A%D8%A7%D9%86%D8%A7%D8%AA-%D8%A7%D9%84%D8%AC%D8%B2%D8%A1-%D8%A7%D9%84%D8%A3%D9%88%D9%84-hanafy-qqfuf/' },
    ],
  },
];
