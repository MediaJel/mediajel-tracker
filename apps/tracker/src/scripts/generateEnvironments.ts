import { S3 } from "aws-sdk";
import * as fs from "fs";
import * as path from "path";

require("dotenv").config();

// Configure AWS SDK. The PRODUCTION context has no AWS_REGION_PROD, only AWS_REGION, which is what the
// SDK has always fallen back to on main. Under turbo the fallback has to be spelled out, because a
// task only sees the variables turbo.json declares for it.
const s3 = new S3({
  region: process.env.AWS_REGION_PROD || process.env.AWS_REGION,
  accessKeyId: process.env.AWS_ACCESS_KEY_ID_PROD,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY_PROD,
});

// Path to the index.ts file
const indexPath = path.join(__dirname, "../adapters/ecommerce.ts");
// Path to the environment.js file
const environmentPath = path.join(__dirname, "environment.js");

const bucketName = process.env.BUCKET_GENERATE_ENVIRONMENTS_PROD;

// Everything below reports failure with console.error and no exit code, so a missing credential
// produces a green deploy step that uploaded nothing. Check up front and fail loudly instead —
// the same reason apps/tracker/scripts/build-env.mjs refuses to build without a collector. The region
// is not on the list: main has uploaded without AWS_REGION_PROD on every deploy.
const required = {
  AWS_ACCESS_KEY_ID_PROD: process.env.AWS_ACCESS_KEY_ID_PROD,
  AWS_SECRET_ACCESS_KEY_PROD: process.env.AWS_SECRET_ACCESS_KEY_PROD,
  BUCKET_GENERATE_ENVIRONMENTS_PROD: bucketName,
};
const absent = Object.entries(required)
  .filter(([, value]) => !value)
  .map(([name]) => name);
if (absent.length > 0) {
  console.error(
    `Cannot upload the environments file: ${absent.join(", ")} ${absent.length === 1 ? "is" : "are"} not set.\n` +
      "  They come from the PRODUCTION CircleCI context, and turbo only passes a task the variables\n" +
      "  declared in its `env` (turbo.json). Without them this script uploads nothing and says so\n" +
      "  only here.",
  );
  process.exit(1);
}
const s3Key = "environments.js";

// Function to upload file to S3
const uploadToS3 = (filePath: string, bucket: string, key: string) => {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      console.error("Error reading file for upload:", err);
      return;
    }

    const params = {
      Bucket: bucket,
      Key: key,
      Body: data,
      ContentType: "application/javascript",
      ACL: "public-read",
    };

    s3.upload(params, (s3Err, data) => {
      if (s3Err) {
        console.error("Error uploading file:", s3Err);
        return;
      }
      console.info(`File uploaded successfully at ${data.Location}`);
    });
  });
};

// Read the content of index.ts file
fs.readFile(indexPath, "utf8", (err, data) => {
  if (err) {
    console.error("Error reading index.ts file:", err);
    return;
  }

  // Regular expression to match case values, descriptions, and events-tracked
  const caseRegex =
    /case\s+"(.*?)":\s+import\(".*?"\)\.then\([\s\S]*?\);\s*\/\/\s*description:\s*"(.*?)"\s*\/\/\s*events-tracked:\s*(\[.*?\])/g;
  let match;
  const environments = [];

  // Extract case values, descriptions, and events-tracked
  while ((match = caseRegex.exec(data)) !== null) {
    const value = match[1];
    const description = match[2];
    const eventsTracked = JSON.parse(match[3].replace(/([\w-]+):/g, '"$1":'));

    // Convert to label format (capitalize first letter and replace hyphens with spaces)
    const label = value
      .split("-")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");

    environments.push({ label, value, description, eventsTracked });
  }

  // Create the formatted string for the environment.js file
  const output = `[\n${environments
    .map(
      (env) =>
        `  {\n    "label": "${env.label}",\n    "value": "${env.value}",\n    "description": "${
          env.description
        }",\n    "eventsTracked": ${JSON.stringify(env.eventsTracked, null, 4)}\n  }`,
    )
    .join(",\n")}\n]`;

  // Write the formatted data to environment.js
  fs.writeFile(environmentPath, output, "utf8", (writeErr) => {
    if (writeErr) {
      console.error("Error writing environment.js file:", writeErr);
      return;
    }
    console.info("environment.js file created successfully!");

    // Upload the file to S3
    uploadToS3(environmentPath, bucketName, s3Key);
  });
});
