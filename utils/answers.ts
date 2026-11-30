import {
  FOOD_QUESTION_PAGES,
  HOUSING_QUESTION_PAGES,
  MOBILITY_QUESTION_PAGES,
  OTHER_QUESTION_PAGES
} from '../constants/questions'

export type Answer = { [key: string]: any }

const QUESTION_PAGES: { [category: string]: Questions.Page[] } = {
  mobility: MOBILITY_QUESTION_PAGES,
  housing: HOUSING_QUESTION_PAGES,
  food: FOOD_QUESTION_PAGES,
  other: OTHER_QUESTION_PAGES
}

// そのページから進める先のページ
const nextPageUids = (page: Questions.Page) => [
  page.defaultNextPageUid,
  page.skipToPageUid,
  ...page.questions.flatMap((q) => q.options?.map((o) => o.nextPageUid) ?? [])
]

// uid のページから先に進める（通る可能性がある）ページ
const reachablePageUids = (pages: Questions.Page[], uid: string) => {
  const reachable = new Set<string>()
  const stack = [uid]
  while (stack.length > 0) {
    const current = stack.pop()
    const page = pages.find((p) => p.uid === current)
    for (const next of page ? nextPageUids(page) : []) {
      if (next && !reachable.has(next)) {
        reachable.add(next)
        stack.push(next)
      }
    }
  }
  return reachable
}

// page から nextUid に進むときに消す項目。page から先に進めたのに、nextUid からはもう通らないページの項目
// （スキップしたときは page の項目も消す）。最初から答え直したときと同じ回答になるようにする
// （例: 移動の mq1 で「いいえ」なら mq2〜mq5 の車の項目、mq6 をスキップしたら mq6・mq7 の移動時間と hasTravelingTime）
export const bypassedKeys = (
  page: Questions.Page,
  nextUid: string,
  skipped: boolean
) => {
  const pages = QUESTION_PAGES[page.category] || []
  const later = reachablePageUids(pages, nextUid)
  later.add(nextUid)
  const bypassed = Array.from(reachablePageUids(pages, page.uid)).filter(
    (uid) => !later.has(uid)
  )
  if (skipped) bypassed.push(page.uid)
  const keys: string[] = []
  for (const bypassedPage of pages.filter((p) => bypassed.includes(p.uid))) {
    keys.push(...bypassedPage.questions.map((q) => q.key))
    if (bypassedPage.beforeSubmitProcess) {
      keys.push(...Object.keys(bypassedPage.beforeSubmitProcess({})))
    }
  }
  return keys
}

export const withoutKeys = (answer: Answer, keys: string[]) => {
  const result = { ...answer }
  for (const key of keys) {
    delete result[key]
  }
  return result
}
