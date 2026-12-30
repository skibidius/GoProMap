import React, { useEffect, useRef, useMemo } from 'react'
import {
  Scissors,
  DiamondPlus,
  LocateFixed,
  Box,
  MountainSnow,
  Layers2,
  Move3D,
  SlidersHorizontal,
  Orbit,
  ImagePlus,
  Palette,
  Map,
  Route,
  Activity,
  RectangleHorizontal,
  Circle,
  Square,
  Navigation2,
  Dot,
  MapPin,
  Bike,
  EyeOff,
  ChevronRight,
  RotateCcw,
  Bookmark,
  FileUp,
  Download,
  MapPinned,
  Pencil,
  PanelTop,
  Check,
} from 'lucide-react'
import { gpsSpans } from '../lib/track.mjs'
import { metrics, themes, cycleStyle, formatTime } from '../lib/style.mjs'
import { IconButton, Range, Color, Select, Section, Switch, Segments, Swatches } from './common'
import { CreditSwitch } from './Credits'
import { ThemeTile } from './ThemeTile'

const tabs = [
  ['style', 'Стиль', Palette],
  ['map', 'Карта', Map],
  ['3d', '3D', Box],
  ['path', 'Трек', Route],
  ['data', 'Данные', Activity],
]
const positions = [
  'Слева вверху',
  'По центру вверху',
  'Справа вверху',
  'Слева',
  'По центру',
  'Справа',
  'Слева внизу',
  'По центру внизу',
  'Справа внизу',
]
function Position({ x, y, change }) {
  return (
    <div className="posGrid">
      {positions.map((name, i) => {
        const a = [4, 50, 96][i % 3],
          b = [7, 50, 93][Math.floor(i / 3)]
        const selected = Math.abs(a - x) < 1 && Math.abs(b - y) < 1
        return (
          <button key={i} title={name} aria-label={name} aria-pressed={selected} onClick={() => change(a, b)}>
            <i />
          </button>
        )
      })}
    </div>
  )
}

function SignalRanges({ meta, offset, selectSpan }) {
  const spans = useMemo(
    () => gpsSpans(meta.points, meta.duration, offset),
    [meta.points, meta.duration, offset],
  )
  const longest = spans.reduce(
    (best, row) => (!best || row[1] - row[0] > best[1] - best[0] ? row : best),
    null,
  )
  const [picked, setPicked] = React.useState(null)
  const span = spans.includes(picked) ? picked : longest
  if (!span) return <p className="hint">Трек за пределами видео. Измените сдвиг GPS.</p>
  if (spans.length === 1 && span[0] < 0.35 && span[1] > meta.duration - 0.35) return null
  return (
    <div className="signalRanges">
      <Select
        label="Участок с GPS"
        value={String(spans.indexOf(span))}
        change={(index) => setPicked(spans[Number(index)])}
        options={spans.map(([a, b], i) => [String(i), formatTime(a, 1) + ' – ' + formatTime(b, 1)])}
      />
      <p className="hint">
        {(spans.length > 1 && span === longest
          ? 'Самый длинный участок без пропусков'
          : 'Без пропусков сигнала') +
          ' · ' +
          formatTime(span[1] - span[0], 1)}
      </p>
      <button className="nextLink" onClick={() => selectSpan(span)}>
        <Scissors size={15} />
        Выделить на таймлайне
        <ChevronRight size={15} />
      </button>
    </div>
  )
}

export function Inspector({
  tab,
  setTab,
  s,
  update,
  meta,
  showPresets,
  onGPX,
  onTrack,
  selectSpan,
  downloadTrack,
  custom,
  setCustom,
  filterMode,
  setFilterMode,
  seek,
  vector,
  requestMap,
  tiles,
  requestRelief,
  elevation,
  onImage,
  reset,
  fitGPX,
  setFitGPX,
  keyframe,
  clearKeys,
  parked,
  sensors,
  busySensor,
}) {
  const panel = useRef()
  useEffect(() => {
    panel.current.scrollTop = 0
  }, [tab])
  const field = (k) => ({ value: s[k], change: (value) => update({ [k]: value }) })
  const range = (k, label, min = 0, max = 100, unit = '%', step = 1, digits = 0) => (
    <Range label={label} {...field(k)} {...{ min, max, unit, step, digits }} />
  )
  const toggle = (k, label, hint, disabled = false) => (
    <Switch label={label} hint={hint} {...field(k)} disabled={disabled} />
  )
  const color = (k, label) => <Color label={label} {...field(k)} />
  const select = (k, label, options) => <Select label={label} {...field(k)} options={options} />
  const hasGPS = !!meta.points.length
  const attached =
    s.map && s.dataMode === 'attached' && s.metrics.length <= 3 && s.shape !== 'circle' && s.base !== 'none'
  const canRelief = hasGPS && !meta.relative
  const canMotion = meta.hasGyro || meta.hasAccel
  const terrain = !!meta.dem && s.relief
  const projection = (
    <Segments
      label="Проекция карты"
      value={s.view3d}
      change={(view3d) => update({ view3d, map: true })}
      options={[
        [false, '2D', Layers2],
        [true, '3D', Box],
      ]}
    />
  )
  const gpsStart = meta.points[0]?.t || 0
  return (
    <aside className="inspector">
      <nav className="tabs" aria-label="Настройки оверлея">
        {tabs.map(([key, label, Icon]) => (
          <button
            key={key}
            className={tab === key ? 'current' : ''}
            aria-pressed={tab === key}
            onClick={() => setTab(key)}
          >
            <Icon size={18} strokeWidth={1.85} />
            {label}
          </button>
        ))}
      </nav>
      <div className="inspectorScroll" ref={panel}>
        {tab === 'style' && (
          <>
            <Section
              title="Стиль карты"
              right={
                <button className="link" onClick={showPresets}>
                  <Bookmark size={14} />
                  Мои стили
                </button>
              }
            >
              <div className="themes">
                {themes.map((t) => (
                  <ThemeTile
                    key={t.id}
                    theme={t}
                    selected={s.id === t.id}
                    onClick={() => update(cycleStyle(s, t))}
                  />
                ))}
              </div>
            </Section>
            <div className="quickView">
              {canRelief && s.base !== 'vector' && s.base !== 'image' && (
                <button className="streetQuick" onClick={requestMap}>
                  <span />
                  <b>Добавить улицы OSM</b>
                  <ChevronRight size={15} />
                </button>
              )}
              {projection}
              <button
                className={'terrainQuick' + (terrain ? ' on' : '')}
                onClick={() => {
                  setTab('3d')
                  if (!s.relief && canRelief) requestRelief(true)
                }}
                title="Настроить движение и высоты"
              >
                <MountainSnow size={17} />
                {elevation.busy ? 'Загрузка…' : 'Рельеф'}
                <SlidersHorizontal size={13} />
              </button>
            </div>
            <Section title="Форма и размер">
              <Segments
                label="Форма карты"
                icons
                options={[
                  ['rect', 'Прямоугольник', RectangleHorizontal],
                  ['square', 'Квадрат', Square],
                  ['circle', 'Круг', Circle],
                  ['wide', 'Панорама', PanelTop],
                ]}
                {...field('shape')}
              />
              {range('size', 'Размер', 10, 75)}
              {range('opacity', 'Плотность фона')}
              {s.shape !== 'circle' && range('radius', 'Скругление', 0, 45)}
            </Section>
            <Section
              title="Цвет маршрута"
              right={
                <label className="hex">
                  {s.accent.toUpperCase()}
                  <input
                    aria-label="Цвет маршрута"
                    type="color"
                    value={s.accent}
                    onChange={(e) => update({ accent: e.target.value })}
                  />
                </label>
              }
            >
              <Swatches {...field('accent')} />
              {range('stroke', 'Толщина', 1, 15, 'px', 0.5, 1)}
              <button className="nextLink" onClick={() => setTab('path')}>
                Линия и маркер
                <ChevronRight size={15} />
              </button>
            </Section>
            <Section title="Расположение">
              <div className="placement">
                <Position x={s.x} y={s.y} change={(x, y) => update({ x, y })} />
                <div>
                  {range('x', 'X')}
                  {range('y', 'Y')}
                </div>
              </div>
              <p className="hint">Перетащите карту в кадре. Потяните за угол, чтобы изменить размер.</p>
            </Section>
            <Section
              title="Анимация"
              right={<IconButton icon={DiamondPlus} label="Ключевой кадр (K)" onClick={keyframe} />}
            >
              {range('visibility', 'Видимость')}
              {s.keys?.length ? (
                <>
                  <div className="keyList">
                    {s.keys.map((k) => (
                      <button
                        key={k.t}
                        onClick={() => seek(k.t)}
                        className={Math.abs(k.t - parked) < 0.04 ? 'active' : ''}
                      >
                        {formatTime(k.t, 2)}
                      </button>
                    ))}
                  </div>
                  {select('ease', 'Переход', [
                    ['smooth', 'Плавно'],
                    ['linear', 'Равномерно'],
                    ['step', 'Без перехода'],
                  ])}
                  <button className="nextLink" onClick={clearKeys}>
                    Убрать анимацию
                    <RotateCcw size={14} />
                  </button>
                </>
              ) : (
                <p className="hint">
                  Нажмите K, затем перемотайте ролик и измените положение, размер, видимость или масштаб
                  карты. Переход сохранится автоматически.
                </p>
              )}
            </Section>
            <Section title="Материал и тени" fold>
              {color('bg', 'Фон')}
              {color('ink', 'Текст и значки')}
              {range('frost', 'Размытие', 0, 30, 'px')}
              {range('sheen', 'Блики')}
              {range('shadow', 'Тень')}
              {range('rim', 'Рамка', 0, 6, 'px', 0.2, 1)}
            </Section>
            <button className="resetAll" onClick={reset}>
              <RotateCcw size={15} />
              Сбросить оформление
            </button>
          </>
        )}
        {tab === 'map' && (
          <>
            <Section title="Подложка">
              {toggle('map', 'Показывать карту')}
              <div className="baseChoices">
                {[
                  ['vector', 'Улицы OSM'],
                  ['paper', 'Стекло'],
                  ['contours', 'Изолинии'],
                  ['grid', 'Сетка'],
                  ['none', 'Без фона'],
                ].map(([id, label]) => (
                  <button
                    key={id}
                    onClick={() => (id === 'vector' ? requestMap() : update({ base: id }))}
                    className={'base ' + id + (s.base === id ? ' chosen' : '')}
                    aria-pressed={s.base === id}
                    disabled={id === 'vector' && (!hasGPS || meta.relative)}
                  >
                    <div className="baseSample">{s.base === id && <Check size={16} />}</div>
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              {onImage && (
                <button className={'imageBtn' + (s.base === 'image' ? ' selected' : '')} onClick={onImage}>
                  <ImagePlus size={16} /> <span>{meta.imageMap?.name || 'Своя карта'}</span>
                  <small>{meta.imageMap ? 'Изменить' : 'PNG · JPG'}</small>
                </button>
              )}
              {meta.imageMap && s.base !== 'image' && (
                <button className="nextLink" onClick={() => update({ base: 'image' })}>
                  Показать свою карту
                  <ChevronRight size={14} />
                </button>
              )}
              {s.base === 'image' ? (
                <>
                  <p className="hint">Изображение и точки привязки доступны до смены маршрута.</p>
                  {range('imageAlpha', 'Непрозрачность')}
                </>
              ) : s.base === 'vector' ? (
                <>
                  <p className="hint">
                    {vector ||
                      (tiles?.key === 'demo'
                        ? 'Офлайн-карта · Интерлакен, Швейцария'
                        : 'Векторные данные OpenFreeMap')}
                  </p>
                  <div className="credits">
                    <a href="https://openfreemap.org/" target="_blank" rel="noreferrer">
                      OpenFreeMap
                    </a>{' '}
                    ©{' '}
                    <a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">
                      OpenMapTiles
                    </a>{' '}
                    ·{' '}
                    <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
                      OpenStreetMap
                    </a>
                  </div>
                </>
              ) : (
                <p className="hint">
                  {terrain
                    ? 'Включён рельеф. Настроить высоты и свет можно во вкладке «3D».'
                    : s.base === 'contours'
                      ? 'Изолинии — декоративный фон. Для дорог и водоёмов выберите «Улицы OSM».'
                      : !hasGPS
                        ? 'Чтобы добавить улицы, загрузите трек GPX.'
                        : 'Локальный режим. Координаты остаются на устройстве.'}
                </p>
              )}
              {['vector', 'contours'].includes(s.base) && range('shade', 'Интенсивность')}
            </Section>
            <div className="inspectorCredit">
              <CreditSwitch {...{ s, meta, tiles, update }} />
            </div>
            <Section title="Движение">
              <Segments
                label="Масштаб карты"
                value={s.follow}
                change={(follow) => update({ follow })}
                options={[
                  [false, 'Весь маршрут'],
                  [true, 'За маркером'],
                ]}
              />
              {s.follow ? (
                <>
                  {range('span', 'Обзор', 20, 20000, 'м', 10)}
                  {range('nudge', 'Смещение', -40, 40)}
                </>
              ) : (
                range('zoom', 'Масштаб', 25, 600)
              )}
              {select('orientation', 'Ориентация', [
                ['north', 'Север вверху'],
                ['course', 'По курсу'],
                ['camera', 'Гироскоп', !meta.hasGyro],
              ])}
              {s.orientation === 'camera' && (
                <>
                  {range('intensity', 'Чувствительность', 0, 160)}
                  {range('stabilize', 'Сглаживание')}
                  {toggle('invert', 'Инвертировать поворот')}
                  <p className="hint">
                    Курс задаёт GPS. Гироскоп добавляет кратковременные повороты и наклоны камеры.
                  </p>
                </>
              )}
              {s.view3d && range('tilt', 'Наклон', 0, 70, '°')}
              {range('bearing', 'Поворот', -180, 180, '°')}
              <button className="nextLink" onClick={() => setTab('3d')}>
                <Move3D size={16} />
                Настроить 3D и рельеф
                <ChevronRight size={15} />
              </button>
            </Section>
            {s.base === 'vector' && (
              <Section title="Слои карты">
                {toggle('roads', 'Дороги')}
                {s.roads && (
                  <>
                    {color('street', 'Цвет дорог')}
                    {range('streetWidth', 'Ширина дорог', 10, 300)}
                  </>
                )}
                {toggle('terrain', 'Леса и парки')}
                {s.terrain && color('land', 'Цвет зелени')}
                {toggle('waterways', 'Водоёмы')}
                {s.waterways && color('water', 'Цвет воды')}
                {toggle('buildings', 'Здания')}
                {toggle('labels', 'Названия')}
              </Section>
            )}
            <Section title="Элементы карты">
              {toggle('compass', 'Компас')}
              {toggle('scale', 'Шкала расстояния')}
              {s.base !== 'grid' && toggle('grid', 'Сетка')}
              {toggle('showName', 'Подпись')}
              {s.showName && (
                <>
                  <input
                    aria-label="Подпись карты"
                    className="textInput"
                    maxLength={40}
                    value={s.title}
                    onChange={(e) => update({ title: e.target.value })}
                  />
                  {range('nameSize', 'Размер текста', 50, 150)}
                </>
              )}
              {toggle('hideLost', 'Скрывать при потере GPS')}
            </Section>
          </>
        )}
        {tab === '3d' && (
          <>
            <Section
              title="Камера"
              right={
                <IconButton
                  icon={RotateCcw}
                  label="Сбросить камеру"
                  onClick={() =>
                    update({
                      view3d: true,
                      motion3d: true,
                      tilt: 41,
                      lift: 0,
                      bearing: 0,
                      vertical: 82,
                      bank: 48,
                      pitchGain: 86,
                      stabilize: 35,
                    })
                  }
                />
              }
            >
              {projection}
              {s.view3d && (
                <>
                  {range('tilt', 'Наклон', 0, 70, '°')}
                  {range('lift', 'Сдвиг по Y', -40, 40)}
                </>
              )}
              {range('bearing', 'Поворот', -180, 180, '°')}
              {select('orientation', 'Ориентация', [
                ['north', 'Север вверху'],
                ['course', 'По курсу'],
                ['camera', 'Гироскоп', !meta.hasGyro],
              ])}
              {s.orientation === 'camera' && range('intensity', 'Поворот камеры', 0, 160)}
              {toggle('follow', 'Следовать за маркером', null, !hasGPS)}
              {s.follow ? range('span', 'Обзор', 20, 20000, 'м', 10) : range('zoom', 'Масштаб', 25, 600)}
              <p className="gestureHint">
                Ведите по карте с зажатой правой кнопкой, чтобы повернуть и наклонить её. Колесо меняет
                масштаб.
              </p>
            </Section>
            <Section title="Рельеф" right={<MountainSnow className="sectionIcon" size={19} />}>
              <Switch
                label="Карта высот"
                value={s.relief && canRelief}
                change={requestRelief}
                disabled={!canRelief}
              />
              {!canRelief ? (
                <p className="hint">Загрузите GPX или выберите видео с GPS, чтобы показать рельеф.</p>
              ) : elevation.busy ? (
                <div className="demLoad">
                  <progress value={elevation.progress} />
                  <span>Загружаю высоты…</span>
                </div>
              ) : terrain ? (
                <>
                  {select('reliefColor', 'Палитра', [
                    ['theme', 'Как в стиле'],
                    ['forest', 'Хвойный лес'],
                    ['stone', 'Графит'],
                    ['ice', 'Снег'],
                    ['sunset', 'Закат'],
                    ['ocean', 'Океан'],
                  ])}
                  {range('exaggeration', 'Высота гор', 0, 250)}
                  {range('hillshade', 'Контраст')}
                  {range('sun', 'Азимут света', 0, 360, '°')}
                  {range('terrainAlpha', 'Плотность')}
                  {s.base === 'contours' && range('contourSpacing', 'Шаг изолиний', 5, 250, 'м', 5)}
                  {s.base === 'none' && (
                    <button className="nextLink" onClick={() => update({ base: 'contours' })}>
                      Показать подложку
                      <ChevronRight size={14} />
                    </button>
                  )}
                  <div className="credits">
                    <a href="https://mapterhorn.com/attribution/" target="_blank" rel="noreferrer">
                      {meta.dem.credit.split(' · mapterhorn.com')[0]}
                    </a>
                  </div>
                </>
              ) : (
                <p className="hint">
                  Высоты местности придадут горам объём, а линия маршрута повторит изгибы склона.
                </p>
              )}
            </Section>
            <Section title="Движение в 3D" right={<Orbit className="sectionIcon" size={18} />}>
              {s.view3d && canMotion ? (
                <>
                  {toggle('motion3d', 'По датчикам камеры')}
                  {s.motion3d && (
                    <>
                      {range('vertical', 'Вверх-вниз', 0, 250)}
                      {meta.hasGyro && range('pitchGain', 'Кивки', 0, 200)}
                      {meta.hasGyro && range('bank', 'Крен', 0, 150)}
                      {range('stabilize', 'Сглаживание')}
                      {toggle('invert', 'Инвертировать движение')}
                      <p className="hint">
                        Наклон и крен берутся из гироскопа. Вертикальное движение оценивается по наклону и
                        ускорению камеры.
                      </p>
                    </>
                  )}
                </>
              ) : (
                <p className="hint">
                  {s.view3d
                    ? 'В этом ролике нет показаний датчиков. Нажмите K и задайте наклон или сдвиг карты в нескольких кадрах.'
                    : 'Включите 3D, чтобы добавить наклоны и покачивание.'}
                </p>
              )}
            </Section>
          </>
        )}
        {tab === 'path' && (
          <>
            <Section
              title="Маршрут"
              right={
                hasGPS &&
                !meta.relative && (
                  <IconButton icon={Download} label="Выгрузить трек" onClick={downloadTrack} />
                )
              }
            >
              <div className="gpsInfo">
                <MapPinned size={20} />
                <div>
                  <b>
                    {custom
                      ? custom.name
                      : meta.demo
                        ? 'Демонстрационный трек'
                        : hasGPS
                          ? 'GPS · ' + meta.camera
                          : 'Нет координат GPS'}
                  </b>
                  <small>
                    {hasGPS
                      ? (meta.points.at(-1).distance / 1000).toFixed(2) +
                        ' км · ' +
                        meta.points.length +
                        ' точек'
                      : 'Импортируйте GPX или нарисуйте путь'}
                  </small>
                </div>
              </div>
              <div className="splitBtns">
                <button className="secondary" onClick={onGPX}>
                  <FileUp size={15} />
                  Загрузить GPX
                </button>
                <button className="secondary" onClick={onTrack}>
                  <Pencil size={15} />
                  Нарисовать
                </button>
              </div>
              {custom && (
                <>
                  <button className="nextLink" onClick={() => setCustom(null)}>
                    Вернуть исходный трек
                    <RotateCcw size={14} />
                  </button>
                  {custom.timed && (
                    <Switch label="Растянуть на всё видео" value={fitGPX} change={setFitGPX} />
                  )}
                </>
              )}
              {!custom && !!meta.raw?.length && (
                <>
                  <Select
                    label="Фильтр GPS"
                    value={filterMode}
                    change={setFilterMode}
                    options={[
                      ['sport', 'Спорт · до 120 км/ч'],
                      ['drive', 'Авто · до 360 км/ч'],
                      ['flight', 'Полёт · до 1260 км/ч'],
                    ]}
                  />
                  <p className="hint">
                    Исключены разрывы сигнала и скачки высоты. Фильтр скорости подберите под вид съёмки.
                  </p>
                </>
              )}
              {hasGPS && (
                <>
                  {range(
                    'offset',
                    'Сдвиг GPS',
                    -Math.ceil(meta.duration),
                    Math.ceil(Math.max(meta.points.at(-1).t, meta.duration)),
                    'с',
                    0.1,
                    1,
                  )}
                  <button className="nextLink" onClick={() => seek(Math.max(0, gpsStart - s.offset))}>
                    К началу трека · {formatTime(Math.max(0, gpsStart - s.offset))}
                    <ChevronRight size={15} />
                  </button>
                  {!meta.relative && <SignalRanges {...{ meta, selectSpan }} offset={s.offset} />}
                </>
              )}
            </Section>
            <Section title="Линия маршрута">
              {select('trace', 'Показывать', [
                ['both', 'Весь с прогрессом'],
                ['past', 'Пройденный путь'],
                ['tail', 'След за маркером'],
                ['full', 'Весь одним цветом'],
              ])}
              {s.trace === 'tail' && range('tail', 'Длина следа', 1, 120, 'с')}
              {select('line', 'Тип линии', [
                ['solid', 'Сплошная'],
                ['dash', 'Штрихи'],
                ['dots', 'Точки'],
                ['speed', 'По скорости'],
              ])}
              <Swatches {...field('accent')} />
              {s.trace === 'both' && color('future', 'Впереди')}
              {range('stroke', 'Толщина', 1, 15, 'px', 0.5, 1)}
              {range('lineOpacity', 'Видимость')}
              {range('outline', 'Обводка', 0, 8, 'px', 0.5, 1)}
              {s.outline > 0 && color('outlineColor', 'Цвет обводки')}
              {range('glow', 'Свечение')}
              {toggle('ends', 'Старт и финиш')}
            </Section>
            <Section title="Маркер">
              <Segments
                icons
                label="Вид маркера"
                options={[
                  ['locate', 'Навигация', LocateFixed],
                  ['arrow', 'Стрелка', Navigation2],
                  ['dot', 'Точка', Dot],
                  ['pin', 'Метка', MapPin],
                  ['bike', 'Велосипед', Bike],
                  ['off', 'Без маркера', EyeOff],
                ]}
                {...field('marker')}
              />
              {s.marker !== 'off' && (
                <>
                  {range('markerSize', 'Размер', 40, 210)}
                  {color('markerColor', 'Контур')}
                  {toggle('pulse', 'Пульсация')}
                </>
              )}
            </Section>
          </>
        )}
        {tab === 'data' && (
          <>
            <Section title="Телеметрия">
              <div className="infoList">
                <div>
                  <span>Источник</span>
                  <strong>{meta.demo ? 'Демо' : meta.camera || 'Видео'}</strong>
                </div>
                <div>
                  <span>GPS</span>
                  <strong>
                    {hasGPS
                      ? formatTime(meta.points.at(-1).coverage) + ' из ' + formatTime(meta.duration)
                      : 'Нет сигнала'}
                  </strong>
                </div>
                <div>
                  <span>Гироскоп</span>
                  <strong>{meta.hasGyro ? 'Доступен' : 'Нет данных'}</strong>
                </div>
                <div>
                  <span>Акселерометр</span>
                  <strong>{meta.hasAccel ? 'Доступен' : 'Нет данных'}</strong>
                </div>
              </div>
              {!hasGPS && (
                <button className="secondary full" onClick={onGPX}>
                  <FileUp size={16} />
                  Добавить внешний трек
                </button>
              )}
              {!hasGPS && meta.hasGyro && toggle('horizon', 'Авиагоризонт')}
            </Section>
            {!meta.demo && (meta.hasGyro || meta.hasAccel) && (
              <Section title="Выгрузить датчики">
                <div className="splitBtns">
                  {meta.hasGyro && (
                    <button className="secondary" disabled={busySensor} onClick={() => sensors('GYRO')}>
                      <Download size={15} />
                      Гироскоп
                    </button>
                  )}
                  {meta.hasAccel && (
                    <button className="secondary" disabled={busySensor} onClick={() => sensors('ACCL')}>
                      <Download size={15} />
                      Ускорение
                    </button>
                  )}
                </div>
                <p className="hint">
                  {busySensor
                    ? 'Читаю измерения…'
                    : 'CSV с исходными измерениями X, Y, Z за весь ролик. Время в секундах, скорость вращения в рад/с, ускорение в м/с².'}
                </p>
              </Section>
            )}
            <Section title="Показатели" right={<span className="muted">{s.metrics.length} / 4</span>}>
              <div className="chips">
                {Object.entries(metrics).map(([k, name]) => {
                  const on = s.metrics.includes(k)
                  const usable =
                    k === 'coords' && meta.relative
                      ? false
                      : k === 'g'
                        ? meta.hasAccel
                        : k === 'roll'
                          ? meta.hasGyro
                          : k === 'time' || hasGPS
                  return (
                    <button
                      key={k}
                      className={on ? 'chosen' : ''}
                      aria-pressed={on}
                      disabled={!on && (!usable || s.metrics.length >= 4)}
                      onClick={() => {
                        update({ metrics: on ? s.metrics.filter((x) => x !== k) : [...s.metrics, k] })
                      }}
                    >
                      {on && <Check size={13} />}
                      {name}
                    </button>
                  )
                })}
              </div>
              {select('dataMode', 'Панель', [
                ['attached', 'Под картой'],
                ['separate', 'Отдельно'],
                ['off', 'Скрыта'],
              ])}
              {!attached && s.dataMode !== 'off' && range('dataSize', 'Размер', 50, 220)}
              {!attached && s.dataMode === 'attached' && (
                <p className="hint">
                  Для выбранной формы и количества показателей панель размещается отдельно. Её можно
                  перетащить.
                </p>
              )}
              {select('units', 'Единицы', [
                ['metric', 'км/ч · м'],
                ['imperial', 'mph · ft'],
              ])}
              <Switch
                label="Десятые доли скорости"
                value={!!s.precision}
                change={(v) => update({ precision: +v })}
              />
              {color('ink', 'Цвет текста')}
            </Section>
            <Section title="График на видео">
              {toggle('graph', 'Показать график')}
              {s.graph &&
                select('graphField', 'Показатель', [
                  ['alt', 'Высота', !hasGPS],
                  ['speed', 'Скорость', !hasGPS],
                  ['roll', 'Крен', !meta.hasGyro],
                  ['g', 'Перегрузка', !meta.hasAccel],
                ])}
            </Section>
          </>
        )}
      </div>
    </aside>
  )
}
