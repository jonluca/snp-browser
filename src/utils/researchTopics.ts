import catalog from "../data/researchTopics.json";
import type { UserGenotype } from "../types/snp";
import { callSignature } from "./callAmbiguity";
import { normalizeRsid } from "./variantIdentity";

const topics = [
  {
    id: "chronotype",
    name: "Body clock",
    question: "Early bird or night owl?",
    context:
      "In a study with activity monitors, the 5% of participants with the most markers for morning preference slept about 25 minutes earlier on average than the 5% with the fewest.",
    pmid: "30696823",
  },
  {
    id: "coffee",
    name: "Coffee",
    question: "How much coffee do people drink?",
    context:
      "One analysis linked eight regions of the genome to coffee drinking. The estimated difference for each extra copy of a studied allele was small, between 0.03 and 0.14 cups a day.",
    pmid: "25288136",
  },
  {
    id: "sleep",
    name: "Sleep",
    question: "How long do people sleep?",
    context:
      "One UK Biobank study of 446,118 adults of European ancestry found 78 regions linked to how long participants said they slept. Other studies focus on very short or long sleep.",
    pmid: "30846698",
  },
  {
    id: "mosquito",
    name: "Mosquito bites",
    question: "Why do some bites itch more?",
    context:
      "Researchers asked people about bite size and itch separately. They found that many of the regions identified in their study contained genes involved in immune responses.",
    pmid: "28199695",
  },
];

type Study = (typeof catalog.studies)[keyof typeof catalog.studies];
type Association = (typeof catalog.records)[number] & Study;
const studies: Record<string, Study> = catalog.studies;
export const topicSource = catalog.source;

function buildIndex() {
  const rows = catalog.records.map((row) => ({ ...row, ...studies[row.study] }));
  return topics.map((topic) => {
    const associations = rows.filter((row) => row.topic === topic.id);
    const byId = new Map<string, Association[]>();
    for (const row of associations) {
      const entries = byId.get(row.rsid);
      if (entries) entries.push(row);
      else byId.set(row.rsid, [row]);
    }
    const markers = Array.from(byId, ([rsid, evidence]) => ({
      rsid,
      evidence,
      genes: [...new Set(evidence.map((row) => row.gene).filter(Boolean))].join(" · "),
      papers: new Set(evidence.map((row) => row.pmid)).size,
      search: [
        rsid,
        ...evidence.flatMap((row) => [row.study, row.trait, row.pmid, row.paper, row.author, row.gene, row.context]),
      ]
        .join("\n")
        .toLowerCase(),
    }));
    return {
      ...topic,
      markers,
      studies: new Set(associations.map((row) => row.study)).size,
      papers: new Set(associations.map((row) => row.pmid)).size,
      associations: associations.length,
    };
  });
}

export const researchTopics = buildIndex();
export type ResearchTopic = (typeof researchTopics)[number];
export const topicMarkerIds = [...new Set(catalog.records.map((row) => row.rsid))];

// Coverage means the file names a marker. Avoid choosing a genotype when duplicates disagree,
// even though no allele-specific interpretation is made here.
export function indexTopicCalls(calls: UserGenotype[]) {
  const byId = new Map<string, UserGenotype | null>();
  for (const call of calls) {
    const id = normalizeRsid(call.rsid);
    if (!id) continue;
    const previous = byId.get(id);
    if (previous === undefined) byId.set(id, call);
    else if (previous && callSignature(previous) !== callSignature(call)) byId.set(id, null);
  }
  return byId;
}

export function topicResults(
  topic: ResearchTopic,
  byId: ReturnType<typeof indexTopicCalls>,
  query: string,
  inFileOnly: boolean,
) {
  const term = query.trim().toLowerCase();
  return topic.markers
    .filter((marker) => (!inFileOnly || byId.has(marker.rsid)) && marker.search.includes(term))
    .sort((a, b) => Number(byId.has(b.rsid)) - Number(byId.has(a.rsid)) || b.papers - a.papers);
}
