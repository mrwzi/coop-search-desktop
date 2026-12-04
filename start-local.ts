process.env.JOB_ENGINE_LOCAL = "1";
process.env.JOB_ENGINE_HOST = "127.0.0.1";
process.env.JOB_ENGINE_PORT ||= "3211";

await import("./local_app/server.ts");
