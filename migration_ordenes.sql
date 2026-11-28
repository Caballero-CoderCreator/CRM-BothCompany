-- =====================================================================
-- BOTH CRM · "UNA ORDEN, UN NÚMERO"  (versión corregida, 27-nov-2026)
-- cotizaciones + pedidos + pagos  →  una sola orden (tabla cotizaciones)
--
-- ⚠ NO CORRER hasta que Carlos apruebe la vista previa de ordenes.html.
-- ⚠ Correr cuando nadie esté usando el CRM. Pegar completo en Supabase > SQL Editor.
-- ⚠ Si se corre dos veces falla en el paso 0 (los respaldos ya existen) y no aplica nada.
--
-- Basada en la propuesta 2_migracion_ordenes.sql, con estos cambios:
--   a) La etapa solo se copia desde un pedido ACTIVO. Si todos los pedidos de una
--      cotización están en la papelera: enviada/rechazada/borrador se quedan igual
--      (la propuesta las mandaba a "eliminado", 5 cotizaciones por $11,523) y las
--      aprobadas pasan a la papelera, restaurables (8 por $3,335).
--   b) No se inventan pagos. Lo cobrado antes sin registro (pedidos "pagado" sin
--      pagos completos) va en cotizaciones.cobrado_previo, así Contabilidad no lo
--      suma como ingreso nuevo.
--   c) Espejo temporal: la tabla pedidos se sigue actualizando sola desde la orden.
--      Contabilidad, Dashboard y el perfil de cliente siguen cuadrando sin tocarlos.
--   d) Los pagos quedan ligados a la orden y a su pedido espejo en ambos sentidos.
--   e) Se quita el paso del catálogo (precio_num): no tiene que ver con esta etapa.
-- Todo corre en una transacción: si algo falla, no se aplica nada.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 0. Respaldos (esquema privado, fuera de la API)
-- ---------------------------------------------------------------------
create schema if not exists respaldo;
revoke all on schema respaldo from anon, authenticated;
create table respaldo.cotizaciones_20261127 as table public.cotizaciones;
create table respaldo.pedidos_20261127      as table public.pedidos;
create table respaldo.pagos_20261127        as table public.pagos;

-- ---------------------------------------------------------------------
-- 1. Freno de seguridad
-- ---------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from (
    select cotizacion_id from public.pedidos
    where cotizacion_id is not null and coalesce(estado, '') <> 'eliminado'
    group by cotizacion_id having count(*) > 1
  ) x;
  if n > 0 then
    raise exception 'Hay % cotizaciones con más de un pedido activo. Revísalas antes de migrar.', n;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. Columnas nuevas en la orden
-- ---------------------------------------------------------------------
alter table public.cotizaciones
  add column if not exists numero_pedido_legacy text,
  add column if not exists pedido_legacy_id     uuid,
  add column if not exists fecha_entrega        date,
  add column if not exists notas_produccion     text,
  add column if not exists no_cobrable          boolean not null default false,
  add column if not exists cobrado_previo       numeric not null default 0,
  add column if not exists aprobada_at          timestamptz,
  add column if not exists entregada_at         timestamptz,
  add column if not exists updated_at           timestamptz default now();

do $$
declare r record;
begin
  for r in
    select conname from pg_constraint
    where conrelid = 'public.cotizaciones'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%estado%'
  loop
    execute format('alter table public.cotizaciones drop constraint %I', r.conname);
  end loop;
end $$;

-- ---------------------------------------------------------------------
-- 3. Pedidos sin cotización → nueva cotización (hoy son 0; queda por seguridad)
-- ---------------------------------------------------------------------
insert into public.cotizaciones (id, cliente_id, numero, estado, total, notas, created_at)
select p.id, p.cliente_id,
       case when exists (select 1 from public.cotizaciones c where c.numero = p.numero)
            then p.numero || '-P' else p.numero end,
       'aprobada', p.total, p.notas, p.created_at
from public.pedidos p
where p.cotizacion_id is null;

update public.pedidos set cotizacion_id = id where cotizacion_id is null;

-- ---------------------------------------------------------------------
-- 4. Pedido → orden
-- ---------------------------------------------------------------------
create temp table pedido_activo on commit drop as
select distinct on (cotizacion_id) *
from public.pedidos
where cotizacion_id is not null and coalesce(estado, '') <> 'eliminado'
order by cotizacion_id, created_at desc;

create temp table pedido_ultimo on commit drop as
select distinct on (cotizacion_id) *
from public.pedidos
where cotizacion_id is not null
order by cotizacion_id, (coalesce(estado, '') = 'eliminado'), created_at desc;

-- 4a. Referencia al pedido viejo (para buscar por PED-… y para el espejo)
update public.cotizaciones c set
  numero_pedido_legacy = pu.numero,
  pedido_legacy_id     = pu.id
from pedido_ultimo pu
where pu.cotizacion_id = c.id;

-- 4b. Etapa, total y fecha de aprobación desde el pedido ACTIVO
update public.cotizaciones c set
  estado = case pa.estado
             when 'pendiente'     then 'aprobada'
             when 'en_produccion' then 'en_produccion'
             when 'listo'         then 'listo'
             when 'entregado'     then 'entregado'
             when 'pagado'        then 'entregado'
             when 'no_cobrable'   then 'entregado'
             else 'aprobada'
           end,
  no_cobrable = coalesce(pa.estado = 'no_cobrable', false),
  total       = coalesce(pa.total, c.total),
  aprobada_at = coalesce(c.aprobada_at, pa.created_at),
  notas = case
            when coalesce(pa.notas, '') <> '' and pa.notas is distinct from c.notas
              then concat_ws(E'\n', nullif(c.notas, ''), 'Notas del pedido: ' || pa.notas)
            else c.notas
          end
from pedido_activo pa
where pa.cotizacion_id = c.id;

-- 4c. Aprobadas cuyo pedido se anuló: a la papelera (se pueden restaurar)
update public.cotizaciones c set
  estado = 'eliminado',
  notas  = concat_ws(E'\n', nullif(c.notas, ''), 'Migración 27-nov-2026: su pedido estaba anulado.')
where c.estado = 'aprobada'
  and exists (select 1 from public.pedidos p where p.cotizacion_id = c.id)
  and not exists (select 1 from pedido_activo pa where pa.cotizacion_id = c.id);

alter table public.cotizaciones add constraint cotizaciones_estado_check check (
  estado in ('borrador','enviada','aprobada','en_produccion','listo','entregado','rechazada','eliminado')
);

-- ---------------------------------------------------------------------
-- 5. Pagos ligados a la orden
-- ---------------------------------------------------------------------
alter table public.pagos add column if not exists cotizacion_id uuid;

update public.pagos g set cotizacion_id = p.cotizacion_id
from public.pedidos p
where p.id = g.pedido_id and g.cotizacion_id is null;

-- ---------------------------------------------------------------------
-- 6. Cobrado antes del nuevo CRM (pedidos "pagado" sin pagos completos)
--    Hoy: 4 órdenes, $1,339.62. No es un pago: no entra a Contabilidad.
-- ---------------------------------------------------------------------
update public.cotizaciones c set
  cobrado_previo = round(coalesce(pa.total, 0) - coalesce(s.pagado, 0), 2)
from pedido_activo pa
left join (
  select cotizacion_id, sum(monto) as pagado from public.pagos group by cotizacion_id
) s on s.cotizacion_id = pa.cotizacion_id
where pa.cotizacion_id = c.id
  and pa.estado = 'pagado'
  and coalesce(pa.total, 0) - coalesce(s.pagado, 0) > 0.009;

-- ---------------------------------------------------------------------
-- 7. Llaves foráneas: quitar cascadas peligrosas
--    (hoy borrar un cliente borra sus cotizaciones, pedidos y PAGOS)
-- ---------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select conname, conrelid::regclass::text as tabla from pg_constraint
    where contype = 'f' and (
         (conrelid = 'public.cotizaciones'::regclass and confrelid = 'public.clientes'::regclass)
      or (conrelid = 'public.pagos'::regclass        and confrelid = 'public.pedidos'::regclass)
    )
  loop
    execute format('alter table %s drop constraint %I', r.tabla, r.conname);
  end loop;
end $$;

alter table public.cotizaciones
  add constraint cotizaciones_cliente_fk
  foreign key (cliente_id) references public.clientes(id) on delete restrict;
alter table public.pagos
  add constraint pagos_cotizacion_fk
  foreign key (cotizacion_id) references public.cotizaciones(id) on delete restrict;
alter table public.pagos
  add constraint pagos_pedido_legacy_fk
  foreign key (pedido_id) references public.pedidos(id) on delete set null;

create index if not exists cotizaciones_estado_idx  on public.cotizaciones (estado);
create index if not exists cotizaciones_cliente_idx on public.cotizaciones (cliente_id);
create index if not exists pagos_cotizacion_idx     on public.pagos (cotizacion_id);

-- ---------------------------------------------------------------------
-- 8. Historial de la orden
-- ---------------------------------------------------------------------
create table if not exists public.orden_eventos (
  id            uuid primary key default gen_random_uuid(),
  cotizacion_id uuid not null references public.cotizaciones(id) on delete cascade,
  tipo          text not null check (tipo in ('estado','pago','edicion','nota')),
  detalle       text,
  datos         jsonb,
  created_at    timestamptz not null default now()
);
create index if not exists orden_eventos_orden_idx on public.orden_eventos (cotizacion_id, created_at desc);

alter table public.orden_eventos enable row level security;
create policy orden_eventos_auth on public.orden_eventos
  for all to authenticated using (true) with check (true);
revoke all on public.orden_eventos from anon;

-- 8a. Antes de guardar la orden: fechas automáticas y número de pedido espejo
create or replace function public.fn_orden_antes() returns trigger
language plpgsql as $$
declare
  v_cambio boolean;
begin
  new.updated_at := now();
  if tg_op = 'INSERT' then
    v_cambio := true;
  else
    v_cambio := new.estado is distinct from old.estado;
  end if;
  if v_cambio then
    if new.estado = 'aprobada'  and new.aprobada_at  is null then new.aprobada_at  := now(); end if;
    if new.estado = 'entregado' and new.entregada_at is null then new.entregada_at := now(); end if;
  end if;
  if new.estado in ('aprobada','en_produccion','listo','entregado') and new.pedido_legacy_id is null then
    new.pedido_legacy_id     := gen_random_uuid();
    new.numero_pedido_legacy := coalesce(new.numero_pedido_legacy, 'PED-' || new.numero);
  end if;
  return new;
end $$;

drop trigger if exists trg_orden_antes on public.cotizaciones;
create trigger trg_orden_antes
  before insert or update on public.cotizaciones
  for each row execute function public.fn_orden_antes();

-- 8b. Después de guardar: historial + espejo en la tabla pedidos
--     (TEMPORAL: se quita cuando Contabilidad, Dashboard y Clientes lean de v_ordenes)
create or replace function public.fn_orden_despues() returns trigger
language plpgsql as $$
declare
  v_pagado numeric;
  v_estado text;
begin
  if tg_op = 'UPDATE' then
    if new.estado is distinct from old.estado then
      insert into public.orden_eventos (cotizacion_id, tipo, detalle)
      values (new.id, 'estado', coalesce(old.estado, '') || ' → ' || new.estado);
    end if;
  end if;

  if new.pedido_legacy_id is not null then
    select coalesce(sum(monto), 0) into v_pagado from public.pagos where cotizacion_id = new.id;
    v_estado := case
      when new.estado not in ('aprobada','en_produccion','listo','entregado') then 'eliminado'
      when new.no_cobrable then 'no_cobrable'
      when new.estado = 'aprobada' then 'pendiente'
      when new.estado = 'entregado'
           and v_pagado + new.cobrado_previo >= coalesce(new.total, 0) - 0.009 then 'pagado'
      else new.estado
    end;
    insert into public.pedidos as p (id, cotizacion_id, cliente_id, numero, estado, total, notas)
    values (new.pedido_legacy_id, new.id, new.cliente_id,
            coalesce(new.numero_pedido_legacy, 'PED-' || new.numero),
            v_estado, new.total, coalesce(new.notas, ''))
    on conflict (id) do update set
      estado     = excluded.estado,
      total      = excluded.total,
      cliente_id = excluded.cliente_id
    where p.estado     is distinct from excluded.estado
       or p.total      is distinct from excluded.total
       or p.cliente_id is distinct from excluded.cliente_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_orden_despues on public.cotizaciones;
create trigger trg_orden_despues
  after insert or update on public.cotizaciones
  for each row execute function public.fn_orden_despues();

-- 8c. Pagos: liga orden ↔ pedido espejo en ambos sentidos
create or replace function public.fn_pago_antes() returns trigger
language plpgsql as $$
begin
  if new.cotizacion_id is null and new.pedido_id is not null then
    select cotizacion_id into new.cotizacion_id from public.pedidos where id = new.pedido_id;
  end if;
  if new.pedido_id is null and new.cotizacion_id is not null then
    select pedido_legacy_id into new.pedido_id from public.cotizaciones where id = new.cotizacion_id;
  end if;
  return new;
end $$;

drop trigger if exists trg_pago_antes on public.pagos;
create trigger trg_pago_antes
  before insert on public.pagos
  for each row execute function public.fn_pago_antes();

-- 8d. Pago nuevo: evento en el historial y refresco del espejo (pasa a "pagado")
create or replace function public.fn_pago_despues() returns trigger
language plpgsql as $$
begin
  if new.cotizacion_id is not null then
    insert into public.orden_eventos (cotizacion_id, tipo, detalle, datos)
    values (new.cotizacion_id, 'pago',
            'Pago de $' || to_char(new.monto, 'FM999,999,990.00') || ' (' || coalesce(new.metodo, '') || ')',
            jsonb_build_object('pago_id', new.id));
    update public.cotizaciones set updated_at = now() where id = new.cotizacion_id;
  end if;
  return null;
end $$;

drop trigger if exists trg_pago_despues on public.pagos;
create trigger trg_pago_despues
  after insert on public.pagos
  for each row execute function public.fn_pago_despues();

-- ---------------------------------------------------------------------
-- 9. Vista de órdenes (saldo calculado, nunca a mano)
-- ---------------------------------------------------------------------
create or replace view public.v_ordenes with (security_invoker = true) as
select
  c.*,
  cl.nombre   as cliente_nombre,
  cl.empresa  as cliente_empresa,
  cl.telefono as cliente_telefono,
  coalesce(pg.pagado, 0) + c.cobrado_previo                                    as pagado,
  greatest(coalesce(c.total, 0) - coalesce(pg.pagado, 0) - c.cobrado_previo, 0) as saldo,
  case
    when c.no_cobrable                                                    then 'no_cobrable'
    when coalesce(pg.pagado, 0) + c.cobrado_previo <= 0                   then 'sin_pago'
    when coalesce(pg.pagado, 0) + c.cobrado_previo < coalesce(c.total, 0) - 0.009 then 'parcial'
    else 'pagado'
  end as estado_cobro
from public.cotizaciones c
left join public.clientes cl on cl.id = c.cliente_id
left join (
  select cotizacion_id, sum(monto) as pagado
  from public.pagos where cotizacion_id is not null
  group by cotizacion_id
) pg on pg.cotizacion_id = c.id;

revoke all on public.v_ordenes from anon;
grant select on public.v_ordenes to authenticated;

comment on table public.pedidos is
  'ESPEJO desde 2026-11-27: la orden vive en cotizaciones. Esta tabla la actualiza el trigger trg_orden_despues. No escribir a mano.';

commit;

-- =====================================================================
-- Revisión después de migrar (solo lectura):
--
-- select estado, estado_cobro, count(*), sum(saldo)
-- from v_ordenes group by 1, 2 order by 1, 2;
--
-- Esperado: por cobrar ≈ $12,758 (19 entregadas, 6 en producción, 4 aprobadas).
-- =====================================================================
