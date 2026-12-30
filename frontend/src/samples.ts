import { sampleStore, type Entity } from '../../skeleton/frontend/src/records.ts'

// Sample records live only in the current editor session, outside the serializable screens.
export function createSamples() {
  const stores = new Map<string, ReturnType<typeof sampleStore>>()
  return {
    forEntity(entity: Entity) {
      const key = JSON.stringify([entity.name, entity.fields])
      if (!stores.has(key)) stores.set(key, sampleStore([], entity.fields))
      return stores.get(key)!
    },
    notices: sampleStore([
      { id: 2, status: 'published', updated: '2026-12-29T09:00:00+09:00', published: '2026-12-29T09:00:00+09:00',
        values: { title: '서비스 정기 점검 안내', body: '안정적인 서비스 제공을 위해 오전 2시부터 3시까지 정기 점검을 진행합니다.' } },
      { id: 1, status: 'draft', updated: '2026-12-28T09:00:00+09:00',
        values: { title: '신규 기능 소개', body: '이번 업데이트에서 추가한 주요 기능을 소개합니다.' } },
    ]),
    partners: sampleStore(),
  }
}
