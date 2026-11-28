-- PDFs de cotizaciones guardados en Supabase (28-nov-2026)
-- El cotizador sube cada PDF a "cotizaciones-pdf", pero ese bucket no existía (el que había se llama
-- "Cotizaciones PDF"), así que ninguna de las 551 cotizaciones tenía su PDF guardado.
--
-- Bucket PRIVADO: nadie puede abrir un PDF adivinando la dirección (COT-424.pdf). El CRM los descarga
-- con un enlace temporal que solo funciona con sesión iniciada. El cotizador sube con la service key.
--
-- Cómo correrlo: Supabase > SQL Editor > pegar todo > Run.

insert into storage.buckets (id, name, public)
values ('cotizaciones-pdf', 'cotizaciones-pdf', false)
on conflict (id) do update set public = false;

-- Usuarios con sesión del CRM pueden leer (descargar) los PDFs de cotizaciones
drop policy if exists "cotizaciones_pdf_leer_crm" on storage.objects;
create policy "cotizaciones_pdf_leer_crm" on storage.objects
  for select to authenticated
  using (bucket_id = 'cotizaciones-pdf');

-- Comprobación: debe salir una fila con public = false
select id, public from storage.buckets where id = 'cotizaciones-pdf';
