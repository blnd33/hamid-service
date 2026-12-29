import { CircleCheck, Columns3, Download, FileSpreadsheet, FileUp, PackagePlus, SearchCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { api, newRequestId, useSubmit } from './api.js';
import { errorText, t } from './i18n.js';
import { Empty, ErrorNote, Field } from './parts.jsx';
import { COLUMNS, NEEDED, guessColumns, readFile, toRows } from './spreadsheet.js';
import { notify } from './toasts.jsx';

const examples = () => [
  { code: '', brand: 'Toyota', model: 'Camry', year: '2018-2024', position: t('position.front'), section: 'A', quantity: 4, price: 85000, cost: 60000 },
  { code: 'KIA-RIO-DR', brand: 'Kia', model: 'Rio', year: '2020', position: t('position.door'), corner: t('corner.front-left'), section: 'B', quantity: 2, price: 40000, cost: 25000 },
];

/** The marks at the start make Excel open Arabic correctly. */
function example() {
  const cell = (value) => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const lines = [COLUMNS.map((c) => t(`column.${c}`)), ...examples().map((row) => COLUMNS.map((c) => row[c]))];
  return URL.createObjectURL(new Blob(['\ufeff', lines.map((line) => line.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }));
}

export function Import() {
  const [file, setFile] = useState(null);
  const [columns, setColumns] = useState({});
  const [check, setCheck] = useState(null);
  const [done, setDone] = useState(null);
  const [requestId, setRequestId] = useState(newRequestId);
  const [problem, setProblem] = useState(null);
  const lines = file ? toRows(file.sheet, columns) : [];
  const ready = NEEDED.every((c) => c in columns);

  const open = async (e) => {
    const [picked] = e.target.files;
    e.target.value = '';
    if (!picked) return;
    setFile(null);
    setCheck(null);
    setDone(null);
    setProblem(null);
    setRequestId(newRequestId());
    try {
      const sheet = await readFile(picked);
      if (sheet.length < 2) return setProblem(t('import.empty'));
      setColumns(guessColumns(sheet[0]));
      setFile({ name: picked.name, sheet });
    } catch (error) {
      console.error(error);
      setProblem(t('import.unreadable'));
    }
  };
  const send = (dryRun) => api('/import', { method: 'POST', body: { rows: lines.map((l) => l.row), dryRun, requestId } });
  const trial = useSubmit(async () => setCheck(await send(true)));
  const save = useSubmit(async () => {
    const result = await send(false);
    setDone(result);
    notify({ icon: PackagePlus, title: t('import.done'), text: t('import.doneText', { count: result.added }) });
  });
  const choose = (column, value) => {
    const { [column]: _, ...rest } = columns;
    setColumns(value === '' ? rest : { ...rest, [column]: Number(value) });
    setCheck(null);
  };
  const errors = check?.rows.map((r, i) => ({ ...r, line: lines[i]?.line })).filter((r) => r.status === 'error') ?? [];

  return (
    <>
      <h1>
        <FileSpreadsheet />
        {t('import.title')}
      </h1>
      <p className="intro">{t('import.intro')}</p>
      <div className="buttons">
        <label className="button primary">
          <FileUp />
          {t('import.choose')}
          <input type="file" className="hidden" accept=".xlsx,.csv,text/csv" onChange={open} />
        </label>
        <a className="button" href="#example" onClick={(e) => (e.currentTarget.href = example())} download="hamid-service-example.csv">
          <Download />
          {t('import.template')}
        </a>
        {file && (
          <span className="quiet">
            <bdi>{file.name}</bdi>
          </span>
        )}
      </div>
      <ErrorNote>{problem}</ErrorNote>
      {done ? (
        <Empty icon={CircleCheck}>
          {t('import.doneText', { count: done.added })}. <Link to="/inventory">{t('nav.inventory')}</Link>
        </Empty>
      ) : (
        file && (
          <>
            <section>
              <h2>
                <Columns3 />
                {t('import.columns')}
              </h2>
              <p className="quiet">{t('import.columnsHint')}</p>
              <div className="matching">
                {COLUMNS.map((column) => (
                  <Field key={column} label={NEEDED.includes(column) ? t(`column.${column}`) : t('optional', { label: t(`column.${column}`) })} hint={column in columns ? String(file.sheet[1][columns[column]] ?? '') : null}>
                    <select value={columns[column] ?? ''} onChange={(e) => choose(column, e.target.value)}>
                      <option value="">{t('import.skip')}</option>
                      {file.sheet[0].map((heading, i) => (
                        <option key={i} value={i}>
                          {String(heading ?? i + 1)}
                        </option>
                      ))}
                    </select>
                  </Field>
                ))}
              </div>
              {!ready && <p className="notice">{t('import.need')}</p>}
              <ErrorNote>{trial.error}</ErrorNote>
              {!check && (
                <button className="primary" disabled={!ready || trial.busy} onClick={trial.submit}>
                  <SearchCheck />
                  {t('import.check')}
                </button>
              )}
            </section>
            {check && (
              <section>
                <dl className="facts">
                  <dt>{t('import.new')}</dt>
                  <dd>{check.added}</dd>
                  <dt>{t('import.pieces')}</dt>
                  <dd>{check.pieces}</dd>
                  <dt>{t('import.exists')}</dt>
                  <dd>{check.skipped}</dd>
                  <dt>{t('import.errors')}</dt>
                  <dd className={errors.length ? 'out' : undefined}>{errors.length}</dd>
                </dl>
                {errors.length > 0 && (
                  <>
                    <p>{t('import.errorHint')}</p>
                    <ul className="people scroll">
                      {errors.slice(0, 100).map((r) => (
                        <li key={r.line}>
                          <strong>{t('import.row', { n: String(r.line) })}</strong>
                          <span>{errorText(r)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <ErrorNote>{save.error}</ErrorNote>
                {check.added ? (
                  <button className="primary" disabled={save.busy} onClick={save.submit}>
                    <PackagePlus />
                    {t('import.save', { count: check.added })}
                  </button>
                ) : (
                  <p>{t('import.nothing')}</p>
                )}
              </section>
            )}
          </>
        )
      )}
    </>
  );
}
