import { ArrowUpRight } from "@phosphor-icons/react/dist/ssr";
import Link from "next/link";
import { viewToQuery, type View } from "@/lib/view";

export const metadata = { title: "콘텐츠 제안 | 인포시즈 GEO" };

// 수치 기준: baseline-2026-10, 2026-11-23 집계 (seed·활성 쿼리, 5개 엔진, 응답 57,307건 · 인용 186,101건).
// 데이터가 쌓이면 바뀌므로, 각 항목의 '탐색에서 보기'로 최신 값을 확인한다.

const KR = { market: ["kr_ax", "kr_security"] };

function See({ view, children = "탐색에서 보기" }: { view: Partial<View>; children?: React.ReactNode }) {
  return (
    <Link href={`/?${viewToQuery({ s: "", f: {}, ...view })}`} className="group inline-flex items-center gap-1 text-[13px] font-medium text-accent">
      {children}
      <ArrowUpRight size={13} className="transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </Link>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <p className="text-[32px] font-semibold leading-none tracking-tight tabular-nums">{value}</p>
      <p className="mt-2 text-[13px] leading-snug text-ink-2">{label}</p>
    </div>
  );
}

function Finding({ title, children, view }: { title: string; children: React.ReactNode; view?: Partial<View> }) {
  return (
    <section className="grid gap-4 border-t border-line py-10 md:grid-cols-[280px_1fr] md:gap-12">
      <div>
        <h2 className="text-lg font-semibold leading-snug tracking-tight">{title}</h2>
        {view && <div className="mt-3"><See view={view} /></div>}
      </div>
      <div className="max-w-[68ch] space-y-4 text-[15px] leading-relaxed text-ink-2 [&_b]:font-semibold [&_b]:text-ink">{children}</div>
    </section>
  );
}

const PLAN = [
  {
    what: "수치가 들어간 고객 사례 페이지",
    why: "Claude가 \"채용공고 외 공개 레퍼런스는 찾지 못했다\"며 실적 검증이 필요하다고 답했습니다. 인용된 고객 사례 페이지의 46%가 통계를 담고 있고, 고객 사례를 인용한 답변의 언급률은 평균의 1.7배입니다.",
    how: "한전 전력망, 반도체 도면 분석(4일 → 10분) 같은 프로젝트를 고객·문제·도입 방식·수치 결과 순서로 한 페이지씩 정리합니다.",
  },
  {
    what: "주제별 해설 글: 온톨로지, GraphRAG, 팔란티어 대안, 문서 AI",
    why: "이 주제의 페이지가 인용되면 언급률이 평균의 5~11배입니다. AI가 이미 인포시즈를 이 주제와 연결하고 있으니, 문제 인지·기술명 단계 질문에서 인용될 정의·비교 글을 늘리면 됩니다.",
    how: "\"온톨로지란\", \"GraphRAG와 RAG 차이\", \"팔란티어 도입 비용과 국내 대안\"처럼 실제 질문 문장을 제목으로 쓰고, 첫 문단에 답을 둡니다. blog.infocz.ai와 네이버 블로그에 함께 올립니다.",
  },
  {
    what: "GOS 보안 해설과 비교 글",
    why: "내부자 위협·OT 보안·규제 주제에서는 인포시즈 연결이 평균보다 약합니다(0.3~0.4배). 국내 보안 문제 인지·기술명 단계 인용은 데이터 보안 주제가 6,747건으로 가장 많고 이글루·소만사·파수·Microsoft가 차지합니다. Google AI 개요는 GOS를 \"연동이 어렵다\"고 소개했습니다.",
    how: "UEBA와 그래프 기반 탐지 비교, 산업기술보호법 증적 대응, SIEM/SOAR 연동 가이드(커넥터·소요 기간)를 씁니다. 연동 가이드는 부정 서술을 직접 반박하는 자료가 됩니다.",
  },
  {
    what: "언론 보도·기고, 기업 정보 프로필",
    why: "인포시즈가 주인공인 제3자 페이지가 인용되면 그 답변의 59%가 인포시즈를 언급합니다. AI넷 기사, 혁신의숲 회사 프로필, 디지틀조선·FA저널·인더스트리뉴스·한국경제 기사가 실제로 언급을 만들었습니다. Claude가 인용하는 출처의 41%는 뉴스입니다.",
    how: "제품 출시·고객 사례마다 보도자료를 내고, 바이라인네트워크·보안뉴스·ZDNet처럼 엔진이 자주 인용하는 매체에 기고합니다. 혁신의숲 등 기업 DB의 회사 소개를 최신으로 맞춥니다.",
  },
  {
    what: "YouTube 데모 영상과 LinkedIn 글",
    why: "Google AI 개요가 가장 많이 인용하는 도메인이 YouTube(1,089건)이고, LinkedIn·네이버 블로그가 뒤를 잇습니다. Google AI 개요는 엔진 중 언급률이 가장 높습니다(국내 AX 5.8%).",
    how: "제품 데모·웨비나 영상을 질문형 제목과 설명란 요약으로 올리고, 같은 내용을 LinkedIn 글로 나눕니다.",
  },
  {
    what: "영문 GOS 페이지와 비교 글",
    why: "미국 보안 질문 16,077건에서 인포시즈 언급은 1건입니다. 미국 질문의 인용은 제품 페이지·블로그·비교 목록(10.7%)이 많고, Exabeam·Proofpoint·DTEX·Gartner가 차지합니다. 인용의 80%는 질문과 같은 언어의 페이지입니다.",
    how: "영문 GOS 제품 페이지, \"insider threat detection tools\" 류 비교 글, 리뷰 플랫폼 등록부터 시작합니다. 미국 시장이 우선순위가 아니라면 이 항목은 미룹니다.",
  },
];

export default function Insights() {
  return (
    <main className="mx-auto max-w-[1100px] px-4 pb-32 pt-12 md:px-8">
      <div className="max-w-[760px]">
        <h1 className="text-3xl font-semibold leading-tight tracking-tight md:text-4xl">
          인포시즈는 업체를 직접 물을 때만 답변에 나옵니다.
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-ink-2">
          문제를 설명하거나 기술 이름으로 묻는 단계에서는 거의 나오지 않습니다. 그 단계에서 인용되는 콘텐츠를 만드는 것이 인용률을 올리는 가장 큰 기회입니다.
        </p>
      </div>

      <div className="mt-12 grid grid-cols-2 gap-x-8 gap-y-10 border-t border-line pt-10 md:grid-cols-4">
        <Stat value="8.6%" label="국내 AX 업체 탐색 질문의 언급률" />
        <Stat value="0.0%" label="문제 인지 단계 언급률 (국내 AX·보안, 미국 보안)" />
        <Stat value="78.5%" label="자사 페이지가 인용된 답변의 언급률. 인용 안 됐을 땐 1.1%" />
        <Stat value="0.35%" label="자사 페이지를 인용한 답변 비율 (57,307건 중 200건)" />
      </div>

      <div className="mt-16">
        <Finding title="언급은 업체 탐색 단계에 몰려 있습니다" view={{ m: "mention", x: "stage", s: "market", v: "heat" }}>
          <p>
            업체 탐색 단계 언급률은 국내 AX <b>8.6%</b>, 국내 보안 <b>4.5%</b>입니다. 기술 상세 단계는 1.8%와 0.6%로 떨어지고, 기술명 인지 단계는 0.2% 이하, 문제 인지 단계는 <b>0%</b>입니다.
          </p>
          <p>
            문제 인지·기술명 인지 단계에서 &ldquo;인용&rdquo;되면 구매 검토 전부터 후보에 오릅니다. 지금은 그 단계 답변의 출처가 전부 다른 회사와 언론 몫입니다.
          </p>
        </Finding>

        <Finding title="자사 페이지가 인용되면 거의 항상 언급됩니다" view={{ m: "citations", x: "domain", f: { brand_role: ["self"] } }}>
          <p>
            자사 페이지가 출처로 붙은 답변의 <b>78.5%</b>가 인포시즈를 언급합니다. 인용되지 않은 답변은 1.1%입니다. 문제는 인용되는 자사 페이지가 거의 없다는 점입니다. 인용된 URL은 17개이고, 홈페이지(95회)와 AI Summit 행사 글(35회)이 대부분입니다.
          </p>
          <p>질문에 직접 답하는 자사 페이지(해설, 비교, 사례)가 없어서 엔진이 가져갈 것이 회사 소개뿐입니다.</p>
        </Finding>

        <Finding title="제3자 기사와 기업 프로필이 언급을 만듭니다" view={{ m: "mention", x: "entity_focus" }}>
          <p>
            인포시즈를 다룬 제3자 페이지가 인용되면 답변의 <b>59%</b>가 인포시즈를 언급합니다. 경쟁사를 다룬 페이지가 인용될 때는 3.0%입니다.
          </p>
          <p>
            형식별로 보면 회사 소개 페이지(혁신의숲 프로필 등)를 인용한 답변의 언급률이 평균의 <b>6.1배</b>, 뉴스는 <b>2.5배</b>입니다. 반대로 기술 문서·FAQ·포럼 페이지를 인용한 답변은 평균보다 낮습니다. 이 페이지들은 대부분 다른 회사가 쓴 것이기 때문입니다.
          </p>
          <See view={{ m: "mention", x: "format" }}>페이지 형식별 언급률 보기</See>
        </Finding>

        <Finding title="AI는 인포시즈를 온톨로지와 연결하고, 보안과는 연결하지 않습니다" view={{ m: "mention", x: "topic" }}>
          <p>
            인용 페이지 주제별 언급률: GraphRAG <b>21.6%</b>, 팔란티어 대안 <b>16.6%</b>, 온톨로지 <b>12.4%</b>, 문서 AI 10.6%. 반면 데이터 보안 1.4%, 내부자 위협 0.7%, OT 보안 0.8%, 규제 0.6%입니다.
          </p>
          <p>
            AXIOM·DELTAflow 쪽 메시지는 자리를 잡았고, GOS 쪽은 비어 있습니다. 국내 보안 질문의 출처는 이글루, 소만사, 파수, Microsoft Learn이 차지합니다.
          </p>
          <See view={{ m: "citations", x: "domain", f: { market: ["kr_security"], brand_role: ["competitor"] } }}>국내 보안 경쟁사 인용 도메인 보기</See>
        </Finding>

        <Finding title="엔진마다 가져가는 출처가 다릅니다" view={{ m: "share", x: "engine", s: "publisher", v: "bar" }}>
          <ul className="space-y-3">
            <li><b>네이버 AI 브리핑</b>: 네이버 블로그가 4,598건으로 1위, 커뮤니티 출처 비중 25.9%. 네이버 블로그 운영이 사실상 필수입니다.</li>
            <li><b>Google AI 개요</b>: YouTube 1위(1,089건), LinkedIn과 네이버 블로그가 상위권. 엔진 중 언급률이 가장 높습니다.</li>
            <li><b>ChatGPT</b>: 제품 페이지 36%, 기술 문서 17%, 정부 사이트 12%(법제처 등). 구조가 분명한 제품·기술 문서를 선호합니다.</li>
            <li><b>Claude</b>: 뉴스가 41%. 바이라인네트워크, 보안뉴스, 벤처스퀘어, 딜사이트 순입니다.</li>
          </ul>
          <See view={{ m: "citations", x: "domain", f: { engine: ["naver_ai_briefing"] } }}>네이버 AI 브리핑 인용 도메인 보기</See>
        </Finding>

        <Finding title="초기 단계 질문에는 뉴스와 블로그·칼럼이 인용됩니다" view={{ m: "share", x: "stage", s: "format", v: "bar", f: KR }}>
          <p>
            국내 문제 인지 단계 인용은 뉴스 31.9%, 블로그·칼럼 20.7%, 제품 페이지 13.0% 순입니다. 업체 탐색 단계로 갈수록 제품 페이지 비중이 26.6%까지 올라갑니다.
          </p>
          <p>
            초기 단계 상위 도메인은 네이버 블로그, Microsoft Learn, Neo4j, 바이라인네트워크, ZDNet, 법제처입니다. 정의를 풀어 주는 글과 규제 해설이 이 단계의 출처가 됩니다.
          </p>
        </Finding>
      </div>

      <section className="mt-10 border-t border-line pt-12">
        <h2 className="text-2xl font-semibold tracking-tight">무엇부터 만들까</h2>
        <p className="mt-2 max-w-[68ch] text-[15px] text-ink-2">효과가 크고 빨리 만들 수 있는 순서입니다.</p>
        <ol className="mt-8 grid gap-4 md:grid-cols-2">
          {PLAN.map((p, i) => (
            <li key={p.what} className={`rounded-2xl border border-line p-6 ${i === 0 ? "bg-accent-soft md:col-span-2" : "bg-surface"}`}>
              <div className="flex items-baseline gap-3">
                <span className="text-sm font-semibold tabular-nums text-accent">{i + 1}</span>
                <h3 className="text-[17px] font-semibold tracking-tight">{p.what}</h3>
              </div>
              <p className="mt-3 text-[14px] leading-relaxed text-ink-2">{p.why}</p>
              <p className="mt-3 text-[14px] leading-relaxed text-ink"><span className="font-medium">만드는 법</span> {p.how}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="mt-16 grid gap-6 border-t border-line pt-10 text-[14px] leading-relaxed text-ink-2 md:grid-cols-2">
        <div>
          <h2 className="text-base font-semibold text-ink">모든 페이지에 공통으로</h2>
          <ul className="mt-3 list-disc space-y-1.5 pl-5">
            <li>제목은 실제 질문 문장으로. 인용된 페이지의 37%가 질문과 문구가 많이 겹칩니다.</li>
            <li>통계와 표를 넣습니다. 인용된 비교 글의 63%, 기술 문서의 54%에 표가 있습니다.</li>
            <li>질문 언어로 씁니다. 인용의 80%가 질문과 같은 언어의 페이지입니다.</li>
            <li>작성일·수정일을 명시합니다. 인용 페이지의 26%는 날짜를 알 수 없습니다.</li>
          </ul>
        </div>
        <div>
          <h2 className="text-base font-semibold text-ink">읽을 때 주의할 점</h2>
          <p className="mt-3">
            언급률 차이는 상관관계입니다. 업체 탐색 질문은 원래 회사 기사·회사 소개를 많이 인용하므로, 형식별 언급률에는 질문 단계의 영향이 섞여 있습니다. 결론을 내기 전에 탐색 화면에서 인지 단계로 필터를 걸어 같은 경향이 남는지 확인하세요. ChatGPT 수집이 아직 진행 중이라 엔진별 수치는 바뀔 수 있습니다.
          </p>
        </div>
      </section>
    </main>
  );
}
