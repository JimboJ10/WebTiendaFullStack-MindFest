import assert from 'node:assert/strict';
import test from 'node:test';

test('jsPDF y AutoTable generan un informe de varias páginas', async () => {
  const { jsPDF } = await import('jspdf');
  const { default: autoTable } = await import('jspdf-autotable');
  const doc = new jsPDF('landscape');
  doc.text('Catálogo de productos', 15, 12);
  const rows = Array.from({ length: 100 }, (_, i) => [`Artículo ${i}`, i, 12.5]);
  autoTable(doc, { head: [['Título', 'Stock', 'Precio']], body: rows });
  assert.ok(doc.getNumberOfPages() > 1);
  const pdf = doc.output();
  assert.match(pdf, /^%PDF-/);
  assert.match(pdf, /99\)/);
  assert.match(pdf, /%%EOF\s*$/);
});

test('SheetJS conserva hojas, acentos, importes, ceros y texto literal', async () => {
  const { utils, write, read } = await import('xlsx');
  const book = utils.book_new();
  const rows = [{ Título: 'Café', Stock: 0, Precio: 12.5 }, { Título: '=A1', Stock: 2, Precio: 4 }];
  const products = utils.json_to_sheet(rows);
  products['!cols'] = [{ wch: 25 }, { wch: 10 }, { wch: 12 }];
  utils.book_append_sheet(book, products, 'Productos');
  utils.book_append_sheet(book, utils.aoa_to_sheet([['Total', rows.length]]), 'Estadísticas');
  const bytes = write(book, { type: 'array', bookType: 'xlsx' });
  const copy = read(bytes, { type: 'array', cellStyles: true });
  assert.deepEqual(copy.SheetNames, ['Productos', 'Estadísticas']);
  assert.deepEqual(utils.sheet_to_json(copy.Sheets.Productos), rows);
  assert.equal(copy.Sheets.Productos.A3.f, undefined);
  assert.equal(copy.Sheets.Estadísticas.B1.v, 2);
  assert.ok(copy.Sheets.Productos['!cols'][0].width > 20);
});
