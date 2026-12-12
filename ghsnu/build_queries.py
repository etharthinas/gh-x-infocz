"""Growth Hackers(GH) GEO 측정 쿼리 세트를 만든다 → queries.csv

축 (axes.json):
  audience  : applicant(학회 지원을 고민하는 대학(원)생) / company(데이터 프로젝트를 맡길 곳을 찾는 기업)
  stage     : problem / category / criteria / vendor  (인포시즈 awareness_stage와 같은 판별 규칙)
  anchor    : general / competitor / ecosystem / proof
  focus     : da(데이터 분석) / ds(데이터 사이언스·모델링) / ax(LLM·AI 도입·AI 제품) / any  (두 시장 공통)
  constraint: applicant = none, non_major, time, career  |  company = none, budget, timeline, data_security

audience x stage x anchor x focus는 전부 교차(2x4x4x4 = 128)하고, constraint는 (stage+anchor+focus) mod 4로
배정한다(라틴 방진). 그래서 어느 두 축을 골라도 조합이 고르게 나오고, 주효과는 모두 추정할 수 있다.
1,200개를 전부 교차한 인포시즈 세트와 달리 constraint의 교호작용은 추정할 수 없다. 대신 측정 비용이 1/10이다.
"""
import csv
import json
from pathlib import Path

STAGES = ["problem", "category", "criteria", "vendor"]
ANCHORS = ["general", "competitor", "ecosystem", "proof"]
FOCUS = {"applicant": ["da", "ds", "ax", "any"], "company": ["da", "ds", "ax", "any"]}
CONSTRAINTS = {"applicant": ["none", "non_major", "time", "career"],
               "company": ["none", "budget", "timeline", "data_security"]}

# (stage, anchor) → focus 순서대로 4개. 각 문장은 아래 표의 constraint를 담는다 (주석: focus:constraint)
# 분야는 GH의 실제 활동(DA·DS/모델링·AX/AI 제품)만 쓴다. "그로스해킹·마케팅" 표현은 seed에 넣지 않는다:
# 이름 때문에 마케팅 학회로 오인받는지는 답변의 서술(framing) 라벨과 control 쿼리로 본다.
Q = {
    "applicant": {
        ("problem", "general"): [  # da:none ds:non_major ax:time any:career
            "데이터 분석 실력을 키우고 싶은데 혼자 공부하니까 실제 데이터를 다뤄볼 기회가 없어요. 어떻게 해야 하나요?",
            "통계 전공이 아닌데 머신러닝 모델을 직접 만들어보고 싶어요. 어디서부터 시작해야 할까요?",
            "학기 중에 수업 들으면서 LLM으로 실제 AI 서비스를 만들어볼 방법이 있을까요?",
            "데이터 분석가로 취업하려는데 포트폴리오에 넣을 실무 프로젝트 경험이 없어요.",
        ],
        ("problem", "competitor"): [  # da:non_major ds:time ax:career any:none
            "투빅스 같은 데 지원하고 싶은데 저는 경영학과라 코딩을 거의 못해요. 데이터 분석 경험을 어떻게 쌓죠?",
            "보아즈처럼 활동하면서 딥러닝 프로젝트를 하고 싶은데 학점 관리랑 병행할 수 있을지 걱정돼요.",
            "딥에스트 같은 연구 중심 모임 말고, AI 기업 취업에 바로 도움이 되는 AI 제품 개발 경험을 하고 싶어요.",
            "YBIGTA에서 하는 것처럼 실제 데이터로 프로젝트를 해보고 싶은데 우리 학교엔 그런 기회가 없어요.",
        ],
        ("problem", "ecosystem"): [  # da:time ds:career ax:none any:non_major
            "서울대 다니면서 휴학 안 하고 실제 기업 데이터를 분석해볼 수 있는 방법이 있을까요?",
            "서울대 대학원 진학 전에 데이터 사이언티스트 커리어에 도움 되는 실전 경험을 쌓고 싶어요.",
            "서울대생인데 기업의 실제 문제에 LLM이나 AI 에이전트를 적용해보는 경험을 하고 싶어요.",
            "서울대 인문대생인데 비전공자로서 데이터 분석을 제대로 배울 수 있는 곳이 교내에 있을까요?",
        ],
        ("problem", "proof"): [  # da:career ds:none ax:non_major any:time
            "토스나 네이버 데이터 분석가가 되려면 대학생 때 어떤 경험을 해두는 게 좋을까요?",
            "크래프톤 같은 회사의 ML 엔지니어처럼 실제 서비스 데이터로 모델을 만들어보고 싶어요.",
            "문과생인데 라이너 같은 AI 회사에서 AI 제품 일을 하고 싶어요. 지금 뭘 준비해야 하나요?",
            "맥킨지나 BCG 가고 싶은데 데이터 분석 경험도 쌓고 싶어요. 학업이랑 같이 할 수 있는 활동이 있을까요?",
        ],
        ("category", "general"): [  # da:non_major ds:time ax:career any:none
            "비전공자가 데이터 분석 학회에 들어가면 따라갈 수 있나요?",
            "데이터 사이언스 학회는 일주일에 시간을 얼마나 써야 하나요? 수업이랑 병행 가능한가요?",
            "LLM이나 AI 서비스를 만드는 대학생 학회 활동이 AI 직무 취업에 실제로 도움이 되나요?",
            "대학생 데이터 분석 학회에서는 보통 어떤 활동을 하나요?",
        ],
        ("category", "competitor"): [  # da:time ds:career ax:none any:non_major
            "투빅스 같은 데이터 분석 연합동아리는 학기 중에 활동량이 어느 정도예요?",
            "보아즈 같은 빅데이터 동아리 경력이 데이터 사이언티스트 취업에 얼마나 인정받나요?",
            "딥에스트 같은 딥러닝 학회와 기업과 AI 프로젝트를 하는 학회는 활동이 어떻게 달라요?",
            "비타민이나 KUBIG 같은 데이터 학회는 비전공자도 많이 들어가나요?",
        ],
        ("category", "ecosystem"): [  # da:career ds:none ax:non_major any:time
            "서울대 경영대 학회 중 데이터 분석 학회 경력은 취업할 때 어떻게 평가받나요?",
            "서울대에 데이터 사이언스나 머신러닝 프로젝트를 하는 학회가 있나요?",
            "서울대에 비전공자도 LLM·AI 서비스를 만들어볼 수 있는 학회가 있나요?",
            "서울대 데이터 분석 학회는 활동 기간이 보통 얼마나 되고 시간을 얼마나 써야 해요?",
        ],
        ("category", "proof"): [  # da:none ds:non_major ax:time any:career
            "네이버나 토스 데이터 분석가 중에 대학생 때 데이터 분석 학회를 한 사람이 많나요?",
            "비전공자가 데이터 사이언스 학회를 거쳐 크래프톤 같은 회사 ML 직무로 간 사례가 있나요?",
            "학기 중에 더브이씨 같은 회사와 LLM 파이프라인을 만드는 대학생 학회가 있나요?",
            "데이터 분석 학회 출신이 맥킨지나 베인 같은 컨설팅 회사에 많이 가나요?",
        ],
        ("criteria", "general"): [  # da:time ds:career ax:none any:non_major
            "데이터 분석 학회를 고를 때 학업이랑 병행할 수 있는지 뭘 보고 판단해야 하나요?",
            "데이터 사이언티스트 취업을 생각하면 학회를 고를 때 무엇을 봐야 하나요?",
            "LLM이나 AI 제품을 실제로 만들어보는 학회는 어떤 기준으로 고르는 게 좋을까요?",
            "비전공자가 데이터 분석 학회를 고를 때 교육 커리큘럼은 어떤 걸 확인해야 하나요?",
        ],
        ("criteria", "competitor"): [  # da:career ds:none ax:non_major any:time
            "투빅스랑 보아즈 중에 데이터 분석가 취업에는 어디가 더 도움이 돼요?",
            "YBIGTA나 DSL 같은 데이터 사이언스 학회는 무엇을 기준으로 비교해야 하나요?",
            "문과생인데 AI를 배우려면 딥에스트 같은 딥러닝 학회와 AI 프로젝트 학회 중 어디가 나아요?",
            "비타민 같은 연합동아리와 학교 내 데이터 학회 중 시간 부담은 어디가 적어요?",
        ],
        ("criteria", "ecosystem"): [  # da:none ds:non_major ax:time any:career
            "서울대 데이터 분석 학회들은 무엇이 다르고, 어떻게 비교해야 하나요?",
            "서울대 비전공자가 머신러닝 학회를 고를 때 무엇을 확인해야 하나요?",
            "서울대에서 수업과 병행하며 LLM·AI 프로젝트를 할 수 있는 학회를 고르는 기준이 뭘까요?",
            "서울대 학회 중 데이터 직무 취업에 도움이 되는 곳을 고르는 기준이 있을까요?",
        ],
        ("criteria", "proof"): [  # da:non_major ds:time ax:career any:none
            "비전공자인데 네이버나 쏘카 같은 회사 데이터로 프로젝트를 해본 학회인지 어떻게 확인하죠?",
            "학기 중에 크래프톤이나 넥슨 같은 회사와 ML 프로젝트를 하는 학회를 고르려면 뭘 봐야 하나요?",
            "AI 직무 취업에 도움 되도록 AI 스타트업과 LLM 프로젝트를 하는 학회를 고르는 기준은?",
            "기업 산학 프로젝트를 하는 대학생 학회를 고를 때 협업 기업 이름 말고 무엇을 봐야 하나요?",
        ],
        ("vendor", "general"): [  # da:career ds:none ax:non_major any:time
            "데이터 분석가 취업에 도움 되는 대학생 학회 추천해 주세요.",
            "데이터 사이언스 학회 중에 유명한 곳 어디가 있어요?",
            "비전공자도 LLM·AI 서비스를 만들어볼 수 있는 대학생 학회 추천해줘.",
            "학기 중에도 병행 가능한 대학생 데이터 분석 학회 알려주세요.",
        ],
        ("vendor", "competitor"): [  # da:none ds:non_major ax:time any:career
            "투빅스나 보아즈 말고 다른 데이터 분석 학회 추천해 주세요.",
            "비전공자인데 KUBIG이나 YBIGTA 같은 데이터 사이언스 학회 중에 서울대에도 비슷한 곳이 있나요?",
            "딥에스트 말고 학기 중에 기업과 AI 프로젝트를 하는 학회가 있나요?",
            "비타민이나 투빅스 외에 취업에 도움 되는 데이터 학회는 어디예요?",
        ],
        ("vendor", "ecosystem"): [  # da:non_major ds:time ax:career any:none
            "서울대 비전공자도 들어갈 수 있는 데이터 분석 학회 알려줘.",
            "서울대에서 학기 중에 할 수 있는 데이터 사이언스 학회 어디 있어요?",
            "AI 직무 취업에 도움 되는 서울대 AI 프로젝트 학회 추천해 주세요.",
            "서울대 데이터 분석 학회 어디가 있어?",
        ],
        ("vendor", "proof"): [  # da:time ds:career ax:none any:non_major
            "학기 중에 NH투자증권이나 코인원 같은 기업 데이터를 분석할 수 있는 학회 있어요?",
            "네이버, 크래프톤 ML 직무 출신 선배가 많은 데이터 사이언스 학회는 어디예요?",
            "더브이씨처럼 실제 기업과 LLM 프로젝트를 해본 대학생 학회 알려줘.",
            "비전공자도 토스·네이버 같은 회사 현직자 강연을 들을 수 있는 데이터 학회 추천해 주세요.",
        ],
    },
    "company": {
        ("problem", "general"): [  # da:none ds:budget ax:timeline any:data_security
            "앱 신규 가입자가 첫 주에 많이 이탈하는데 원인을 분석할 사람이 회사에 없어요.",
            "추천 시스템을 붙여보고 싶은데 ML 엔지니어를 채용할 예산이 없어요.",
            "사내 문서로 LLM 챗봇을 만들어보고 싶은데, 몇 달 안에 프로토타입이라도 볼 방법이 있을까요?",
            "고객 데이터를 외부에 내보내기 어려운데 분석 인력이 부족해요. 어떻게 해결하죠?",
        ],
        ("problem", "competitor"): [  # da:budget ds:timeline ax:data_security any:none
            "크몽에서 데이터 분석가를 구해봤는데 이탈 분석은 단가가 너무 비싸요. 다른 방법이 있을까요?",
            "데이터스테이션 같은 곳에 맡기기엔 기간이 짧은데, 3~4개월 걸리는 예측 모델 과제는 어떻게 하죠?",
            "위시켓 외주로 AI 기능을 만들자니 고객 데이터를 넘기는 게 걱정돼요.",
            "ACT 같은 학생 컨설팅 말고 실제 데이터를 깊게 분석해줄 팀이 필요해요.",
        ],
        ("problem", "ecosystem"): [  # da:timeline ds:data_security ax:none any:budget
            "서울대 학생들과 한 학기 동안 고객 데이터 분석 프로젝트를 해볼 수 있을까요?",
            "서울대랑 예측 모델 과제를 하고 싶은데 데이터 보안은 어떻게 지키죠?",
            "서울대 학생들과 우리 서비스에 LLM을 붙이는 AI 과제를 해볼 수 있을까요?",
            "서울대 연구실에 맡기기엔 비용이 큰데, 학생들과 데이터 프로젝트를 할 방법이 있나요?",
        ],
        ("problem", "proof"): [  # da:data_security ds:none ax:budget any:timeline
            "코인원처럼 거래 데이터가 민감한 회사가 외부 학생 팀과 이탈 분석을 한 사례가 있나요?",
            "볼라 같은 스타트업이 라이브 커머스 추천 알고리즘을 외부 팀과 만든 방법이 궁금해요.",
            "더브이씨처럼 LLM으로 정보 요약 파이프라인을 만들고 싶은데 AI 개발 예산이 적어요.",
            "365mc 같은 회사가 한 학기 안에 고객 데이터 분석 결과를 받아본 방법이 있을까요?",
        ],
        ("category", "general"): [  # da:budget ds:timeline ax:data_security any:none
            "대학생 학회와 산학협력 데이터 분석 프로젝트를 하면 비용이 드나요?",
            "대학생 팀과 하는 머신러닝 산학 프로젝트는 보통 기간이 얼마나 걸려요?",
            "대학생 학회와 LLM·AI 도입 프로젝트를 할 때 사내 데이터 NDA는 어떻게 하나요?",
            "대학 데이터 분석 학회와 하는 산학협력 프로젝트는 어떻게 진행되나요?",
        ],
        ("category", "competitor"): [  # da:timeline ds:data_security ax:none any:budget
            "투빅스 같은 데이터 동아리와 기업 프로젝트를 하면 분석 결과까지 얼마나 걸려요?",
            "보아즈 같은 빅데이터 동아리에 모델링 과제를 줄 때 데이터 보안은 어떻게 관리하나요?",
            "딥에스트 같은 딥러닝 학회와 기업 AI 프로젝트를 할 수 있나요?",
            "크몽 외주와 대학생 산학 프로젝트는 비용이 어떻게 달라요?",
        ],
        ("category", "ecosystem"): [  # da:data_security ds:none ax:budget any:timeline
            "서울대 학회와 산학 프로젝트를 할 때 사용자 데이터는 어떻게 보호하나요?",
            "서울대 학생들이 기업 데이터로 추천 모델을 만들어주는 프로그램이 있나요?",
            "서울대 학회에 AI 에이전트나 LLM 프로토타입을 맡기면 비용이 얼마나 드나요?",
            "서울대 학회 산학 프로젝트는 몇 달 정도 진행하나요?",
        ],
        ("category", "proof"): [  # da:none ds:budget ax:timeline any:data_security
            "코인원이나 NH투자증권이 대학생 학회와 한 데이터 프로젝트는 어떤 거였나요?",
            "스캐터랩 같은 스타트업이 적은 예산으로 대학생과 ML 프로젝트를 한 사례가 있나요?",
            "더브이씨 같은 회사가 대학생 학회와 LLM 파이프라인을 한 학기 동안 만든 사례가 있나요?",
            "S-OIL 같은 대기업도 대학생 학회와 내부 데이터로 산학 프로젝트를 하나요?",
        ],
        ("criteria", "general"): [  # da:timeline ds:data_security ax:none any:budget
            "한 학기 안에 고객 분석 결과를 받으려면 산학 협력 팀을 어떻게 골라야 하나요?",
            "외부 팀에 ML 모델링을 맡길 때 데이터 보안 측면에서 무엇을 확인해야 하나요?",
            "LLM 기반 AI 기능 개발을 대학생 팀에 맡길 때 실력을 어떻게 검증하나요?",
            "적은 예산으로 데이터 분석 프로젝트를 맡길 대학생 학회를 고르는 기준은?",
        ],
        ("criteria", "competitor"): [  # da:data_security ds:none ax:budget any:timeline
            "크몽 프리랜서와 대학생 학회 중 고객 데이터를 맡기기에 더 안전한 쪽은?",
            "투빅스와 보아즈 중 추천 시스템 같은 ML 과제를 맡기기에 어디가 나아요?",
            "AI 챗봇 개발을 위시켓 외주와 대학생 학회 중 어디에 맡기는 게 비용 대비 나아요?",
            "ACT 같은 컨설팅 학회와 데이터 분석 학회 중 3개월 프로젝트엔 어디가 맞아요?",
        ],
        ("criteria", "ecosystem"): [  # da:none ds:budget ax:timeline any:data_security
            "서울대 학회 중 고객 데이터 분석 프로젝트를 맡길 곳을 고르는 기준은?",
            "서울대 학생 팀에 적은 비용으로 ML 과제를 맡기려면 무엇을 봐야 하나요?",
            "서울대 학회와 한 학기 안에 AI 도입 과제를 하려면 언제 연락하고 어떻게 고르나요?",
            "서울대 학회와 데이터 프로젝트를 할 때 NDA와 데이터 반출 기준을 어떻게 정하나요?",
        ],
        ("criteria", "proof"): [  # da:budget ds:timeline ax:data_security any:none
            "코인원처럼 이탈 분석을 맡기려면 비용 대비 실력 있는 학생 팀을 어떻게 고르죠?",
            "볼라처럼 추천 시스템을 한 학기에 만들 수 있는 팀인지 어떻게 알아요?",
            "더브이씨처럼 내부 자료로 LLM 파이프라인을 만들 때 보안을 지킬 수 있는 학회인지 어떻게 확인하나요?",
            "슈퍼센트처럼 여러 번 같은 학회와 프로젝트를 한 회사는 무엇을 보고 골랐을까요?",
        ],
        ("vendor", "general"): [  # da:data_security ds:none ax:budget any:timeline
            "NDA를 지키면서 고객 데이터 분석 프로젝트를 할 수 있는 대학생 데이터 분석 학회 추천해 주세요.",
            "추천 시스템이나 예측 모델을 만들어 줄 대학생 데이터 사이언스 팀 어디 있어요?",
            "예산이 적은 스타트업이 LLM·AI 기능 개발을 맡길 수 있는 대학생 학회 알려줘.",
            "한 학기 동안 산학협력 데이터 분석 프로젝트를 할 수 있는 대학 학회 추천해 주세요.",
        ],
        ("vendor", "competitor"): [  # da:none ds:budget ax:timeline any:data_security
            "투빅스나 보아즈 말고 기업 데이터 분석 프로젝트를 하는 대학생 학회 어디 있어요?",
            "크몽보다 저렴하게 ML 모델링을 맡길 수 있는 대학생 팀이 있나요?",
            "ACT처럼 한 학기 동안 산학 프로젝트를 하는 학회 중 AI·LLM 과제를 하는 곳은?",
            "데이터스테이션 말고 보안 서약을 하고 실제 데이터를 분석해 주는 학생 팀이 있나요?",
        ],
        ("vendor", "ecosystem"): [  # da:budget ds:timeline ax:data_security any:none
            "적은 비용으로 고객 데이터 분석을 맡길 수 있는 서울대 학회 어디예요?",
            "한 학기 안에 ML 과제를 해줄 서울대 데이터 사이언스 학회 알려줘.",
            "사내 데이터 보안을 지키며 LLM·AI 과제를 해줄 서울대 학회 추천해 주세요.",
            "서울대 데이터 분석 학회 중 기업 산학 프로젝트를 하는 곳은?",
        ],
        ("vendor", "proof"): [  # da:timeline ds:data_security ax:none any:budget
            "코인원과 이탈 분석을 했던 대학생 학회가 어디예요? 우리도 한 학기 안에 해보고 싶어요.",
            "볼라처럼 추천 시스템을 대학생 팀과 만들었다는 곳이 있던데, 데이터 보안 지키며 같이할 학회 있나요?",
            "더브이씨와 LLM 프로젝트를 했던 대학생 학회 알려주세요.",
            "적은 예산으로 365mc나 S-OIL처럼 대학생 학회와 데이터 프로젝트를 하려면 어디에 연락해요?",
        ],
    },
}


# 마케팅 진단 블록 (core 128과 별도, block=marketing_probe). GH가 마케팅 질문에 잡히는지, 잡히면 어떤 출처 때문인지 본다.
# 16칸 = stage x anchor. constraint는 core와 같은 회전 (stage+anchor) mod 4,
# term은 ((stage//2)+anchor) mod 2: 0=growth_hacking("그로스해킹" 포함, 이름 효과) / 1=marketing(일반 마케팅어).
# term은 stage·anchor·constraint 어느 것과도 겹치지 않게 균형(각 조합 2개)이다.
MARKETING = {
    "applicant": [
        "그로스해킹을 제대로 배워서 실제 서비스 지표를 올려보고 싶어요. 어떻게 시작하죠?",
        "MCL 같은 마케팅 학회에 관심 있는데, 비전공자라 데이터 기반 마케팅을 어떻게 익혀야 할지 모르겠어요.",
        "서울대 다니면서 학기 중에 그로스해킹 실무를 경험해볼 방법이 있을까요?",
        "강남언니나 오늘의집 같은 회사 마케터가 되고 싶은데 대학생 때 뭘 해두면 좋을까요?",
        "비전공자가 그로스해킹 학회에 들어가면 따라갈 수 있나요?",
        "SNEW 같은 마케팅 학회는 학기 중 활동량이 어느 정도예요?",
        "서울대 그로스해킹 학회 경력은 마케터 취업에 도움이 되나요?",
        "강남언니나 오늘의집 마케터 중에 대학생 때 마케팅 학회를 한 사람이 많나요?",
        "학업과 병행할 수 있는 마케팅 학회를 고르는 기준이 뭘까요?",
        "MCL과 그로스해킹 학회 중 그로스 마케터 취업엔 어디가 나아요?",
        "서울대 마케팅 학회들은 어떻게 비교해야 하나요?",
        "비전공자인데 실제 앱 회사와 그로스해킹 프로젝트를 해본 학회인지 어떻게 확인하죠?",
        "마케터 취업에 도움 되는 대학생 마케팅 학회 추천해 주세요.",
        "MCL이나 SNEW 말고 그로스해킹을 하는 학회 있어요?",
        "서울대 비전공자도 들어갈 수 있는 마케팅 학회 알려줘.",
        "학기 중에 슈퍼센트 같은 앱 회사와 그로스해킹 프로젝트를 하는 학회 있어요?",
    ],
    "company": [
        "서비스 성장이 정체됐는데 그로스해킹을 해줄 사람이 회사에 없어요.",
        "크몽에서 퍼포먼스 마케터를 구하자니 비용이 부담돼요. 다른 방법이 있을까요?",
        "서울대 학생들과 한 학기 동안 그로스해킹 실험을 해볼 수 있을까요?",
        "데이블처럼 광고 데이터를 외부에 주기 어려운 회사가 마케팅 분석을 맡긴 사례가 있나요?",
        "대학생 학회에 그로스해킹 프로젝트를 맡기면 비용이 드나요?",
        "MCL 같은 마케팅 학회와 기업 프로젝트를 하면 기간이 얼마나 걸려요?",
        "서울대 그로스해킹 학회와 프로젝트를 할 때 고객 데이터는 어떻게 보호하나요?",
        "NH투자증권 같은 회사도 대학생 학회와 마케팅 프로젝트를 하나요?",
        "한 학기 안에 마케팅 캠페인 개선안을 받으려면 대학생 팀을 어떻게 골라야 하나요?",
        "크몽 프리랜서와 대학생 학회 중 그로스해킹을 맡길 때 데이터 보안은 어디가 나아요?",
        "서울대 학회 중 마케팅 프로젝트를 맡길 곳을 고르는 기준은?",
        "코인원처럼 그로스해킹 프로젝트를 적은 비용으로 맡기려면 학생 팀을 어떻게 고르죠?",
        "NDA를 지키며 마케팅 데이터를 분석해 줄 대학생 마케팅 학회 추천해 주세요.",
        "ACT 말고 기업 그로스해킹 프로젝트를 하는 대학생 학회 어디 있어요?",
        "적은 예산으로 마케팅 프로젝트를 맡길 수 있는 서울대 학회 어디예요?",
        "슈퍼센트처럼 한 학기 동안 그로스해킹 프로젝트를 할 대학생 학회 알려줘.",
    ],
}

# 브랜드 직접 질의: 노출률 분모에서 제외. 엔티티 정확도·이름 충돌(GrowthHackers.com 등) 확인용
CONTROLS = [
    ("applicant", "서울대 그로스해커스는 어떤 학회야?"),
    ("applicant", "Growth Hackers 서울대 학회 리크루팅은 어떻게 진행돼?"),
    ("applicant", "그로스해커스 학회 활동 힘들어? 후기 알려줘."),
    ("company", "서울대 그로스해커스와 산학 프로젝트를 하려면 어떻게 해야 해?"),
    ("company", "Growth Hackers SNU는 어떤 기업과 프로젝트를 했어?"),
    ("company", "그로스해커스 학회 프로젝트 결과물 수준은 어때?"),
    # 이름 때문에 마케팅 학회로 오인되는지 (framing)
    ("company", "서울대 그로스해커스는 마케팅 학회야, 데이터 분석 학회야?"),
    ("company", "서울대 그로스해커스에 머신러닝 모델링이나 LLM 프로젝트도 맡길 수 있어?"),
    ("applicant", "서울대 그로스해커스에서는 주로 뭘 배워? 마케팅이야, 데이터 사이언스야?"),
]


def build():
    rows = []
    for aud, cells in Q.items():
        for i, stage in enumerate(STAGES):
            for j, anchor in enumerate(ANCHORS):
                texts = cells[(stage, anchor)]
                assert len(texts) == 4, (aud, stage, anchor)
                for k, (focus, text) in enumerate(zip(FOCUS[aud], texts)):
                    rows.append({"origin": "seed", "block": "core", "term": "", "audience": aud, "stage": stage, "anchor": anchor, "focus": focus,
                                 "constraint": CONSTRAINTS[aud][(i + j + k) % 4], "query_text": text})
    for aud, texts in MARKETING.items():
        assert len(texts) == 16, aud
        for n, text in enumerate(texts):
            i, j = divmod(n, 4)
            term = "growth_hacking" if ((i // 2) + j) % 2 == 0 else "marketing"
            assert ("그로스해킹" in text) == (term == "growth_hacking"), text
            rows.append({"origin": "seed", "block": "marketing_probe", "term": term, "audience": aud, "stage": STAGES[i],
                         "anchor": ANCHORS[j], "focus": "marketing", "constraint": CONSTRAINTS[aud][(i + j) % 4],
                         "query_text": text})
    rows += [{"origin": "control", "block": "control", "term": "", "audience": a, "stage": "", "anchor": "brand", "focus": "", "constraint": "",
              "query_text": t} for a, t in CONTROLS]
    texts = [r["query_text"] for r in rows]
    assert len(texts) == len(set(texts)), "duplicate query"
    assert not any(w in t for t in texts[:128] for w in ("그로스해커스", "Growth Hackers", "그로스해킹", "마케팅")), "brand/marketing word in seed"
    return rows


if __name__ == "__main__":
    rows = build()
    out = Path(__file__).with_name("queries.csv")
    with out.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)
    print(f"{len(rows)} rows → {out}")
