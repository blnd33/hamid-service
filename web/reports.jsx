import { Banknote, Boxes, Calendar, ChartColumn, CircleCheck, Hourglass, ShoppingCart, TrendingUp, Trophy, Undo2, Users } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useLoad } from './api.js';
import { dateTime, dayText, money, t } from './i18n.js';
import { Empty, ErrorNote, Field, IconTile, ProductName } from './parts.jsx';

const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const RANGES = {
  today: (d) => d,
  week: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - 6),
  month: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
  year: (d) => new Date(d.getFullYear(), 0, 1),
};

export function Reports() {
  const [range, setRange] = useState('month');
  const [by, setBy] = useState('day');
  const [own, setOwn] = useState({ from: '', to: '' });
  const from = range === 'custom' ? own.from : range === 'all' ? '' : iso(RANGES[range](new Date()));
  const to = range === 'custom' ? own.to : '';
  const { data: r, error } = useLoad(`/reports?${new URLSearchParams({ from, to, by })}`);
  return (
    <>
      <h1>
        {t('nav.reports')}
      </h1>
      <div className="filters">
        <Field icon={Calendar} label={t('report.period')}>
          <select value={range} onChange={(e) => setRange(e.target.value)}>
            {['today', 'week', 'month', 'year', 'all', 'custom'].map((x) => (
              <option key={x} value={x}>
                {t(`report.${x}`)}
              </option>
            ))}
          </select>
        </Field>
        {range === 'custom' && (
          <>
            <Field label={t('report.from')}>
              <input type="date" value={own.from} onChange={(e) => setOwn({ ...own, from: e.target.value })} />
            </Field>
            <Field label={t('report.to')}>
              <input type="date" value={own.to} onChange={(e) => setOwn({ ...own, to: e.target.value })} />
            </Field>
          </>
        )}
      </div>
      <ErrorNote>{error}</ErrorNote>
      {r && (
        <>
          <ul className="stats four">
            <Figure icon={Banknote} color="blue" label={t('report.sales')} value={money(r.totals.sales)} />
            <Figure icon={TrendingUp} color="green" label={t('report.profit')} value={money(r.totals.profit)} />
            <Figure icon={ShoppingCart} color="teal" label={t('report.pieces')} value={r.totals.pieces.toLocaleString('en')} />
            <Figure icon={Undo2} color="purple" label={t('report.returned')} value={r.totals.returned.toLocaleString('en')} />
          </ul>
          {r.totals.withoutCost > 0 && <p className="quiet">{t('report.withoutCost', { count: r.totals.withoutCost })}</p>}
          <section>
            <header className="heading">
              <h2>
                <Calendar />
                {by === 'day' ? t('report.byDay') : t('report.byMonth')}
              </h2>
              <div className="switch">
                {['day', 'month'].map((x) => (
                  <button key={x} aria-pressed={by === x} onClick={() => setBy(x)}>
                    {x === 'day' ? t('report.byDay') : t('report.byMonth')}
                  </button>
                ))}
              </div>
            </header>
            {r.periods.length ? <Sales heading={by === 'day' ? t('report.date') : t('report.monthHeading')} rows={r.periods.map((p) => ({ ...p, key: p.period, name: dayText(p.period) }))} /> : <Empty icon={ChartColumn}>{t('report.none')}</Empty>}
          </section>
          {r.employees.length > 0 && (
            <section>
              <h2>
                <Users />
                {t('report.byEmployee')}
              </h2>
              <Sales heading={t('report.employee')} rows={r.employees.map((e) => ({ ...e, key: e.name, name: <bdi>{e.name}</bdi> }))} />
            </section>
          )}
          {r.best.length > 0 && (
            <section>
              <h2>
                <Trophy />
                {t('report.best')}
              </h2>
              <Sales heading={t('report.window')} rows={r.best.map((p) => ({ ...p, pieces: p.sold, key: p.id, name: <ProductLink product={p} /> }))} />
            </section>
          )}
          <section>
            <h2>
              <Hourglass />
              {t('report.slow')}
            </h2>
            <p className="quiet">{t('report.slowHint')}</p>
            {r.slow.length ? (
              <div className="scroll-x">
                <table className="report">
                  <thead>
                    <tr>
                      <th scope="col">{t('report.window')}</th>
                      <th scope="col">{t('report.inStock')}</th>
                      <th scope="col">{t('report.value')}</th>
                      <th scope="col">{t('report.lastSold')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.slow.map((p) => (
                      <tr key={p.id}>
                        <th scope="row">
                          <ProductLink product={p} />
                        </th>
                        <td>{p.total}</td>
                        <td>{p.value === null ? '' : money(p.value)}</td>
                        <td>{p.lastSold ? dateTime(p.lastSold) : t('report.never')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <Empty icon={CircleCheck}>{t('report.slowNone')}</Empty>
            )}
          </section>
          <section>
            <h2>
              <Boxes />
              {t('report.inStock')}
            </h2>
            <ul className="stats two">
              <Figure icon={Banknote} color="blue" label={t('report.stockCost')} value={money(r.stock.cost)} />
              <Figure icon={TrendingUp} color="green" label={t('report.stockPrice')} value={money(r.stock.price)} />
            </ul>
          </section>
        </>
      )}
    </>
  );
}

const ProductLink = ({ product }) => (
  <Link to={`/products/${product.id}`}>
    <ProductName product={product} />
  </Link>
);

const Figure = ({ icon, color, label, value }) => (
  <li className="stat">
    <div>
      <IconTile icon={icon} color={color} />
      <b>{value}</b>
      <span>{label}</span>
    </div>
  </li>
);

/** The bar under each sales figure is its share of the largest one shown. */
function Sales({ heading, rows }) {
  const most = Math.max(1, ...rows.map((r) => r.sales));
  return (
    <div className="scroll-x">
      <table className="report">
        <thead>
          <tr>
            <th scope="col">{heading}</th>
            <th scope="col">{t('report.pieces')}</th>
            <th scope="col">{t('report.sales')}</th>
            <th scope="col">{t('report.profit')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.name}</th>
              <td>{r.pieces}</td>
              <td>
                {money(r.sales)}
                <span className="share" aria-hidden="true" style={{ width: `${(Math.max(0, r.sales) / most) * 100}%` }} />
              </td>
              <td className={r.profit < 0 ? 'out' : undefined}>{money(r.profit)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
