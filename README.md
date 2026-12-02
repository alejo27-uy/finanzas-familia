# Finanzas Familia

App web (PWA) para llevar el presupuesto del hogar desde el celular: gastos por categoría y medio de pago, cuotas de tarjeta, préstamos y leasing, liquidación del personal, importación de extractos y conciliación.

- **Frontend:** HTML + JavaScript sin build (`index.html`, `app.js`, `logic.js`, `styles.css`). Se publica con GitHub Pages.
- **Datos:** Supabase (Postgres + Auth). Tablas `fin_*`, protegidas con Row Level Security por grupo familiar. La clave incluida en `app.js` es la *publishable key*: no da acceso a datos sin iniciar sesión.
- **Instalación en el celular:** abrir la URL de Pages y elegir "Agregar a pantalla de inicio".

`logic.js` contiene los cálculos (cuotas, sistema francés, liquidaciones, parseo de extractos, conciliación) sin dependencias, para poder testearlos por separado.
