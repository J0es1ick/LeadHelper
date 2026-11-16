import type { Member, TeamDepartment } from "../../shared/types";
export type TeamGroup = {
  id: string;
  name: string;
  members: Member[];
  allMembers: Member[];
  children: TeamGroup[];
};
export type TeamRow =
  | { kind: "department"; group: TeamGroup; depth: number }
  | { kind: "member"; member: Member };
const compare = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "ru", { numeric: true });
export function groupTeam(
  members: Member[],
  roots: TeamDepartment[] = [],
): TeamGroup[] {
  const departments = new Map<string, TeamDepartment>();
  for (const department of [
    ...roots,
    ...members.flatMap((m) => m.departments || []),
  ])
    departments.set(department.id, department);
  const parents = new Map<string, string>();
  for (const d of departments.values())
    if (d.parent && d.parent !== d.id && departments.has(d.parent))
      parents.set(d.id, d.parent);
  for (const id of parents.keys()) {
    const seen = new Set<string>();
    let current: string | undefined = id;
    while (current) {
      if (seen.has(current)) {
        parents.delete(id);
        break;
      }
      seen.add(current);
      current = parents.get(current);
    }
  }
  const depth = (id: string) => {
    let n = 0;
    while (parents.has(id)) {
      id = parents.get(id)!;
      n++;
    }
    return n;
  };
  const nodes = new Map<string, TeamGroup>(
    [...departments.values()].map((d) => [
      d.id,
      { id: d.id, name: d.name, members: [], allMembers: [], children: [] },
    ]),
  );
  const other: TeamGroup = {
    id: "__unassigned",
    name: "Без отдела",
    members: [],
    allMembers: [],
    children: [],
  };
  for (const member of members) {
    // Multiple department assignments must not double count a person/hours.
    const choices = [...(member.departments || [])].sort(
      (a, b) =>
        depth(b.id) - depth(a.id) || compare(a, b) || a.id.localeCompare(b.id),
    );
    (nodes.get(choices[0]?.id) || other).members.push(member);
  }
  const forest: TeamGroup[] = [];
  for (const node of nodes.values()) {
    const parent = nodes.get(parents.get(node.id) || "");
    (parent ? parent.children : forest).push(node);
  }
  function prepare(group: TeamGroup): boolean {
    group.children = group.children.filter(prepare).sort(compare);
    group.members.sort(compare);
    group.allMembers = [
      ...group.members,
      ...group.children.flatMap((c) => c.allMembers),
    ];
    return group.allMembers.length > 0;
  }
  const groups = forest.filter(prepare).sort(compare);
  if (prepare(other)) groups.push(other);
  return groups;
}
export function teamRows(
  groups: TeamGroup[],
  collapsed: Set<string>,
): TeamRow[] {
  if (groups.length === 1 && !groups[0].children.length)
    return groups[0].members.map((member) => ({ kind: "member", member }));
  const rows: TeamRow[] = [];
  function add(group: TeamGroup, depth: number) {
    rows.push({ kind: "department", group, depth });
    if (collapsed.has(group.id)) return;
    rows.push(
      ...group.members.map((member): TeamRow => ({ kind: "member", member })),
    );
    group.children.forEach((c) => add(c, depth + 1));
  }
  groups.forEach((g) => add(g, 0));
  return rows;
}
