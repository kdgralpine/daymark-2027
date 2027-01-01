import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import first from "../../daymark/drizzle/0000_cuddly_darwin.sql";
import second from "../../daymark/drizzle/0001_salty_northstar.sql";
import third from "../../daymark/drizzle/0002_desktop_calendar_refresh.sql";

// Only the existing Daymark routes import this adapter. The renderer receives
// JSON results, never a database handle or a way to supply SQL.
export const env = {};
const migrations = [first, second, third];
function adapt(db) {
  function prepared(sql, args=[]) {
    const statement=db.prepare(sql);
    return {
      bind: (...params)=>prepared(sql,params),
      first: ()=>statement.get(...args) ?? null,
      all: ()=>({results:statement.all(...args)}),
      run: ()=>({meta:statement.run(...args)})
    };
  }
  return {
    prepare:prepared,
    batch(list) {
      db.exec("BEGIN IMMEDIATE");
      try {
        const values=list.map(stmt=>stmt.all());
        db.exec("COMMIT");
        return values;
      } catch(e) {
        db.exec("ROLLBACK");
        throw e;
      }
    }
  };
}
function feedKey(folder,storage){
  if(!storage?.isEncryptionAvailable())return;
  const file=path.join(folder,"calendar-key.bin");
  if(!fs.existsSync(file)) {
    fs.writeFileSync(file,storage.encryptString(randomBytes(32).toString("base64")),{flag:"wx",mode:0o600});
  }
  const key=storage.decryptString(fs.readFileSync(file));
  if(Buffer.from(key,"base64").length!==32)throw Error("Invalid local key");
  return key;
}

export function openDatabase(folder,storage){
  fs.mkdirSync(folder,{recursive:true,mode:0o700});
  const db = new DatabaseSync(path.join(folder,"planner.sqlite"),{allowExtension:false});
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;");
  const version=db.prepare("PRAGMA user_version").get().user_version;
  if(version>migrations.length)throw Error("Newer database");
  for(let i=version;i<migrations.length;i++) {
    db.exec("BEGIN IMMEDIATE");
    try {
      db.exec(migrations[i]);
      db.exec("PRAGMA user_version="+(i+1));
      db.exec("COMMIT");
    }catch(e){db.exec("ROLLBACK");throw e;}
  }
  env.DB=adapt(db);
  try {env.FEED_KEY=feedKey(folder,storage);}
  catch {env.FEED_KEY=undefined;} // Never fall back to storing feed URLs in plain text.
  return {
    wallpaperEnabled:()=>!!db.prepare("SELECT 1 FROM desktop_link WHERE slot='desktop' AND owner='windows' AND approved IS NOT NULL").get(),
    connect(hash){
      const at=Date.now();
      db.prepare("INSERT OR REPLACE INTO desktop_link(slot,key_hash,owner,requested,approved) VALUES ('desktop',?,'windows',?,?)").run(hash,at,at);
    },
    disconnect(){
      db.exec("DELETE FROM desktop_link WHERE slot='desktop'; UPDATE feeds SET desktop_key=NULL,desktop_attempt=0;");
    },
    close(){
      env.DB=undefined;
      env.FEED_KEY=undefined;
      db.close();
    }
  };
}
