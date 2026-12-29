import initSqlJs, { type Database, type SqlValue } from 'sql.js';
import wasmDataUrl from 'sql.js/dist/sql-wasm.wasm?url&inline';
import type { Row } from '../lib/db';

// This module is only selected by vite.demo.config.ts. No Tauri commands,
// filesystem database, network connection, or browser storage is used.
let database:Promise<Database>|null=null;
async function getDb(){
  if(!database){
    if(!wasmDataUrl.startsWith('data:'))throw new Error('Demo must include offline SQLite bytes');
    const wasmBinary=Uint8Array.from(atob(wasmDataUrl.split(',')[1]),c=>c.charCodeAt(0));
    database=initSqlJs({wasmBinary:wasmBinary.buffer}).then(SQL=>new SQL.Database());
  }
  return database;
}
async function execute(sql:string,params:unknown[]=[]){
  const d=await getDb();d.run(sql,params as SqlValue[]);
  return {rows_affected:d.getRowsModified()};
}
async function query(sql:string,params:unknown[]=[]):Promise<Row[]>{
  const d=await getDb();const stmt=d.prepare(sql);const rows:Row[]=[];
  try{stmt.bind(params as SqlValue[]);while(stmt.step())rows.push(stmt.getAsObject() as Row);return rows;}
  finally{stmt.free();}
}
export const db={execute,query,getPath:async()=>'memory:fictional-demo'};
