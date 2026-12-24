// frontend/src/pages/landing/topicGraph.js
//
// The links of the real prerequisite graph, exactly as seeded by
// backend/scripts/seed_topics.py. topicGraph.test.js fails if they drift.

export const NEEDS = {
  "Recursion": ["Functions", "Control Flow"],
  "Linked Lists": ["Pointers & References"],
  "Binary Trees": ["Linked Lists", "Recursion"],
  "Binary Search Trees": ["Binary Trees"],
  "Heaps": ["Binary Trees", "Arrays"],
  "Priority Queue": ["Heaps"],
  "Graphs": ["Linked Lists", "Arrays"],
  "Tries": ["Hash Maps"],
  "Segment Trees": ["Binary Trees", "Arrays"],
  "Union Find": ["Arrays"],
  "Balanced Trees": ["Binary Search Trees"],
  "Binary Search": ["Arrays"],
  "Two Pointers": ["Arrays"],
  "Sliding Window": ["Two Pointers"],
  "Graph Traversal": ["Graphs", "Queues", "Recursion"],
  "Dijkstra": ["Graph Traversal", "Priority Queue", "Greedy Algorithms"],
  "Dynamic Programming": ["Recursion", "Complexity Analysis"],
  "Greedy Algorithms": ["Sorting"],
  "Backtracking": ["Recursion"],
  "Topological Sort": ["Graphs", "Graph Traversal"],
  "Hashing": ["Hash Maps"],
  "Concurrency": ["Processes & Threads"],
  "Locks": ["Concurrency"],
  "Virtual Memory": ["Memory Management"],
  "Indexing": ["SQL", "Binary Search Trees"],
  "Transactions": ["SQL"],
  "Sharding": ["SQL", "NoSQL", "Scalability"],
  "Replication": ["SQL", "Distributed Systems"],
  "Load Balancing": ["Networking"],
  "WebSockets": ["Networking", "REST APIs"],
  "gRPC": ["Networking", "REST APIs"],
  "Caching": ["Hash Maps"],
  "Microservices": ["REST APIs", "Networking"],
  "Message Queues": ["Distributed Systems"],
  "Scalability": ["Load Balancing", "Caching"],
  "Consistency Models": ["Distributed Systems"],
  "Consensus": ["Distributed Systems", "Consistency Models"],
  "Distributed Systems": ["Networking", "Concurrency"],
  "Rate Limiting": ["Caching", "Hash Maps"],
  "API Gateway": ["Microservices", "REST APIs"],
  "Event-Driven Architecture": ["Message Queues"],
  "Disaster Recovery": ["Replication", "Distributed Systems"],
  "ML Basics": ["Statistics", "Linear Algebra"],
  "Overfitting": ["ML Basics"],
  "Gradient Descent": ["Calculus", "Linear Algebra"],
  "Neural Networks": ["Gradient Descent", "Linear Algebra"],
  "CNNs": ["Neural Networks"],
  "RNNs": ["Neural Networks"],
  "Attention Mechanism": ["Neural Networks", "Embeddings"],
  "Transformers": ["Attention Mechanism", "Embeddings"],
  "Model Evaluation": ["Statistics", "ML Basics"],
  "SOLID Principles": ["OOP"],
  "Design Patterns": ["SOLID Principles"],
  "Dependency Injection": ["OOP", "SOLID Principles"],
  "Authorization": ["Authentication"],
  "JWT Tokens": ["Authentication", "Encryption"],
  "OAuth": ["Authentication", "JWT Tokens"],
  "SQL Injection": ["SQL"],
  "Leadership": ["Behavioral Storytelling"],
  "Conflict Resolution": ["Behavioral Storytelling", "Communication"],
  "Decision Making": ["Ownership", "Communication"],
};

// What to study to fill a gap, first things first. The same walk as
// get_full_study_path() in backend/engines/knowledge_graph.py.
export function studyPath(topic, seen = new Set()) {
  if (seen.has(topic)) return [];
  seen.add(topic);
  return [...(NEEDS[topic] ?? []).flatMap((need) => studyPath(need, seen)), topic];
}

// The path as rows, the gap alone on top and each topic below everything
// that needs it, with x from 0 to 100.
export function layoutPath(topic) {
  const path = studyPath(topic);
  const row = Object.fromEntries(path.map((t) => [t, 0]));
  // Walk from the gap down: the path lists needs before what needs them.
  [...path].reverse().forEach((t) => (NEEDS[t] ?? []).forEach((n) => { row[n] = Math.max(row[n], row[t] + 1); }));
  const rows = [];
  path.forEach((t) => { (rows[row[t]] ??= []).push(t); });
  const x = {};
  rows.forEach((r, i) => {
    const under = (t) => {
      const above = path.filter((p) => NEEDS[p]?.includes(t));
      return above.reduce((sum, p) => sum + x[p], 0) / (above.length || 1);
    };
    const sorted = i === 0 ? r : [...r].sort((a, b) => under(a) - under(b));
    // A topic alone in its row steps aside, so longer links pass it clearly.
    sorted.forEach((t, j) => { x[t] = r.length === 1 ? (i === 0 ? 50 : i % 2 ? 33 : 64) : ((j + 0.5) / r.length) * 100; });
  });
  const nodes = path.map((t, i) => ({ name: t, order: i + 1, row: row[t], x: x[t], y: rows.length === 1 ? 50 : 9 + (row[t] / (rows.length - 1)) * 82 }));
  const at = Object.fromEntries(nodes.map((n) => [n.name, n]));
  const links = path.flatMap((t) => (NEEDS[t] ?? []).map((n) => ({ from: at[t], to: at[n] })));
  return { nodes, links, rows: rows.length };
}
