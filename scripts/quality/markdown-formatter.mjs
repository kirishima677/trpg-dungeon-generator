export default function formatter({ results }) {
  process.stdout.write(JSON.stringify(results) + '\n');
}
