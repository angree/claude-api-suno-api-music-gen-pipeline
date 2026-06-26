// suno_music_generator.js - FINAL VERSION
import fs from 'fs/promises';
import fsSync from 'fs';
import path from 'path';
import readlineSync from 'readline-sync';
import chalk from 'chalk';
import axios from 'axios';
import csv from 'csv-parser';
import { createReadStream } from 'fs';

// ============= CONFIGURATION =============
// Suno API key (from your sunoapi.org account). Provide it via the SUNO_API_KEY
// environment variable, or paste it between the quotes below.
const SUNO_API_KEY = process.env.SUNO_API_KEY || 'YOUR_SUNO_API_KEY';
const SUNO_API_BASE = 'https://api.sunoapi.org/api/v1';

// API limits
const API_LIMITS = {
  maxConcurrent: 20,
  maxPerMinute: 30,
  pollInterval: 5000,
  maxPollAttempts: 360,
  retryDelay: 2000
};

// SUNO models
const SUNO_MODELS = {
  'V5': {
    name: 'V5',
    displayName: 'V5 (Latest)',
    maxLength: 5000,
    maxDuration: '8 minutes'
  },
  'V4_5PLUS': {
    name: 'V4_5PLUS',
    displayName: 'V4.5+',
    maxLength: 5000,
    maxDuration: '8 minutes'
  },
  'V4_5': {
    name: 'V4_5',
    displayName: 'V4.5',
    maxLength: 5000,
    maxDuration: '8 minutes'
  },
  'V4': {
    name: 'V4',
    displayName: 'V4',
    maxLength: 3000,
    maxDuration: '4 minutes'
  },
  'V3_5': {
    name: 'V3_5',
    displayName: 'V3.5',
    maxLength: 3000,
    maxDuration: '4 minutes'
  }
};

// Save pending tasks
async function savePendingTasks(tasks) {
  const pendingFile = './suno_music/pending_tasks.json';
  await ensureDirectory('./suno_music');
  console.log(chalk.gray(`Saving ${tasks.length} tasks to pending_tasks.json`));
  await fs.writeFile(pendingFile, JSON.stringify(tasks, null, 2));
}

// Load pending tasks
async function loadPendingTasks() {
  const pendingFile = './suno_music/pending_tasks.json';
  try {
    const data = await fs.readFile(pendingFile, 'utf-8');
    const tasks = JSON.parse(data);
    return tasks;
  } catch (err) {
    return [];
  }
}

// Clear pending tasks
async function clearPendingTasks() {
  const pendingFile = './suno_music/pending_tasks.json';
  try {
    await fs.unlink(pendingFile);
    console.log(chalk.gray('Cleared pending tasks'));
  } catch {}
}

// Zapisz task ID i song ID do historii
async function saveTaskId(taskId, songId, filename) {
  const historyFile = './suno_music/generation_history.json';
  await ensureDirectory('./suno_music');
  
  let history = [];
  try {
    const data = await fs.readFile(historyFile, 'utf-8');
    history = JSON.parse(data);
  } catch {}
  
  history.push({
    taskId,
    songId,
    filename: path.basename(filename),
    timestamp: new Date().toISOString()
  });
  
  await fs.writeFile(historyFile, JSON.stringify(history, null, 2));
}

// Check task status using correct endpoint
async function checkTaskStatus(taskId) {
  try {
    const url = `${SUNO_API_BASE}/generate/record-info?taskId=${taskId}`;
    
    const response = await axios.get(url, {
      headers: {
        'Authorization': `Bearer ${SUNO_API_KEY}`
      }
    });
    
    if (response.data.code !== 200) {
      return { status: 'error', error: response.data.msg };
    }
    
    const data = response.data.data;
    
    // POPRAWKA - zwracamy WSZYSTKIE utwory, nie tylko pierwszy
    if (data.status === 'SUCCESS' && data.response && data.response.sunoData) {
      const songs = data.response.sunoData;
      if (songs.length > 0) {
        return {
          status: 'completed',
          songs: songs  // RETURN THE ARRAY OF ALL TRACKS
        };
      }
    } else if (data.status === 'PENDING' || data.status === 'TEXT_SUCCESS' || data.status === 'FIRST_SUCCESS') {
      return { status: 'pending', taskStatus: data.status };
    } else if (data.status === 'FAILED' || data.status === 'ERROR') {
      return { status: 'failed', error: data.errorMessage || 'Unknown error' };
    }
    
    return { status: 'pending' };
    
  } catch (error) {
    console.error(chalk.red(`Error checking ${taskId}:`), error.message);
    return { status: 'error', error: error.message };
  }
}


// Recovery mode
async function recoveryMode() {
  console.log(chalk.cyan('\n🔄 Recovery Mode'));
  console.log(chalk.gray('─'.repeat(60)));
  
  const pendingTasks = await loadPendingTasks();
  
  if (pendingTasks.length === 0) {
    console.log(chalk.yellow('No pending tasks found'));
    return { completed: [], failed: [] };
  }
  
  console.log(chalk.green(`Found ${pendingTasks.length} pending tasks`));
  const proceed = readlineSync.keyInYN('Try to recover these tasks?');
  
  if (!proceed) {
    const clear = readlineSync.keyInYN('Clear pending tasks list?');
    if (clear) await clearPendingTasks();
    return { completed: [], failed: [] };
  }
  
  const completed = [];
  const failed = [];
  const stillPending = [];
  
  console.log(chalk.yellow('\n⏳ Checking task statuses...'));
  
  for (const task of pendingTasks) {
    console.log(chalk.blue(`\nChecking: ${task.taskId}`));
    
    const status = await checkTaskStatus(task.taskId);
    
    if (status.status === 'completed' && status.songs) {
      for (const [idx, song] of status.songs.entries()) {
        const safeTitle = (song.title || 'untitled').replace(/[^a-z0-9]/gi, '_').substring(0, 50);
        const filename = `./suno_music/${task.promptId}_${task.attempt}_v${idx+1}_${safeTitle}.mp3`;
        
        try {
          await fs.access(filename);
          console.log(chalk.gray(`✓ Already downloaded: ${path.basename(filename)}`));
          completed.push({ ...task, filename, version: idx+1 });
        } catch {
          console.log(chalk.blue(`📥 Downloading: ${path.basename(filename)}`));
          await downloadMP3(song.audioUrl, filename);
          completed.push({ ...task, filename, version: idx+1 });
        }
      }
    } else if (status.status === 'failed') {
      console.log(chalk.red(`✗ Failed: ${status.error}`));
      failed.push(task);
    } else {
      console.log(chalk.yellow(`⏳ Still pending (${status.taskStatus || 'processing'})`));
      stillPending.push(task);
    }
    
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  
  if (stillPending.length > 0) {
    await savePendingTasks(stillPending);
    console.log(chalk.yellow(`\n${stillPending.length} tasks still pending`));
  } else {
    await clearPendingTasks();
  }
  
  console.log(chalk.green(`\n✓ Recovered: ${completed.length}`));
  console.log(chalk.red(`✗ Failed: ${failed.length}`));
  console.log(chalk.yellow(`⏳ Still pending: ${stillPending.length}`));
  
  return { completed, failed };
}

// Browse files
async function browseGeneratedFiles() {
  console.log(chalk.cyan('\n📁 Browse Generated Files'));
  console.log(chalk.gray('─'.repeat(60)));
  
  const musicDir = './suno_music';
  
  try {
    await ensureDirectory(musicDir);
    const files = await fs.readdir(musicDir);
    const mp3Files = files.filter(f => f.endsWith('.mp3'));
    const jsonFiles = files.filter(f => f.endsWith('.json'));
    
    console.log(chalk.green(`\nFound ${mp3Files.length} MP3 files`));
    console.log(chalk.blue(`Found ${jsonFiles.length} report files`));
    
    if (mp3Files.length > 0) {
      console.log(chalk.yellow('\n🎵 Recent MP3 files:'));
      mp3Files.slice(-10).forEach(file => {
        const stats = fsSync.statSync(path.join(musicDir, file));
        const sizeMB = (stats.size / 1024 / 1024).toFixed(2);
        console.log(chalk.white(`  - ${file} (${sizeMB} MB)`));
      });
    }
    
    const pendingTasks = await loadPendingTasks();
    if (pendingTasks.length > 0) {
      console.log(chalk.yellow(`\n⚠️ ${pendingTasks.length} tasks still pending`));
    }
    
  } catch (error) {
    console.log(chalk.red(`Error: ${error.message}`));
  }
}

// Print banner
function printBanner() {
  console.clear();
  console.log(chalk.magenta('═══════════════════════════════════════════════════════'));
  console.log(chalk.magenta.bold('        🎶 SUNO MUSIC GENERATOR v2.0 🎶         '));
  console.log(chalk.magenta('═══════════════════════════════════════════════════════'));
  console.log();
}

// Main menu
async function mainMenu() {
  console.log(chalk.cyan('\n📋 Main Menu'));
  console.log(chalk.gray('─'.repeat(60)));
  
  const options = [
    'Generate new music',
    'Recovery mode (check pending tasks)',
    'Browse generated files',
    'Configure settings'
  ];
  
  const choice = readlineSync.keyInSelect(options, 'Choose action:', { cancel: 'Exit' });
  return choice;
}

// Configure settings
async function configureSettings() {
  console.log(chalk.cyan('\n⚙️ Configuration'));
  console.log(chalk.gray('─'.repeat(60)));
  
  console.log(chalk.white(`Current settings:`));
  console.log(chalk.gray(`  Poll interval: ${API_LIMITS.pollInterval / 1000}s`));
  console.log(chalk.gray(`  Max attempts: ${API_LIMITS.maxPollAttempts}`));
  console.log(chalk.gray(`  Max wait: ${(API_LIMITS.maxPollAttempts * API_LIMITS.pollInterval / 60000).toFixed(1)} minutes`));
  
  const change = readlineSync.keyInYN('\nChange settings?');
  if (change) {
    const newInterval = readlineSync.questionInt('Poll interval in seconds (default 5): ') || 5;
    const newMaxTime = readlineSync.questionInt('Max wait time in minutes (default 30): ') || 30;
    
    API_LIMITS.pollInterval = newInterval * 1000;
    API_LIMITS.maxPollAttempts = Math.floor((newMaxTime * 60000) / API_LIMITS.pollInterval);
    
    console.log(chalk.green('✓ Settings updated'));
  }
}

// Read CSV
async function readPromptsFromCSV(filename) {
  return new Promise((resolve, reject) => {
    const prompts = [];
    createReadStream(filename)
      .pipe(csv())
      .on('data', (row) => {
        if (row.prompt) {
          prompts.push({
            id: row.id || prompts.length + 1,
            prompt: row.prompt
          });
        }
      })
      .on('end', () => resolve(prompts))
      .on('error', (error) => reject(error));
  });
}

// Ensure directory
async function ensureDirectory(dir) {
  try {
    await fs.access(dir);
  } catch {
    await fs.mkdir(dir, { recursive: true });
  }
}

// Submit generation - POPRAWIONE v2
async function submitGeneration(prompt, model, instrumental, webhookUrl, negativeTags, attempt = 1) {
  try {
    let requestBody;

    // KEY LOGIC:
    // - For INSTRUMENTALS: the CSV prompt is a STYLE DESCRIPTION, not lyrics
    //   So: style = description from CSV, prompt = "" (no lyrics)
    // - For VOCALS from manual input: the user provides lyrics and style separately

    if (instrumental) {
      // INSTRUMENTAL: the music description goes to STYLE, prompt is empty (no lyrics)
      requestBody = {
        prompt: "",  // No lyrics for an instrumental
        customMode: true,
        instrumental: true,
        model: SUNO_MODELS[model].name,
        style: prompt.style || prompt.prompt,  // Style description from CSV or manual
        title: prompt.title || `Instrumental ${prompt.id || attempt}`,
        callBackUrl: webhookUrl
      };
    } else {
      // WITH VOCALS: prompt is the lyrics, style is the style
      requestBody = {
        prompt: prompt.prompt,  // Lyrics
        customMode: true,
        instrumental: false,
        model: SUNO_MODELS[model].name,
        style: prompt.style || "",
        title: prompt.title || `Generation ${attempt}`,
        callBackUrl: webhookUrl
      };
    }

    // Add negative tags if present
    if (negativeTags) {
      requestBody.negativeTags = negativeTags;
    }

    // LOGGING - show what we are sending
    console.log(chalk.gray(`\n─── Request #${prompt.id || 'manual'} ───`));
    console.log(chalk.cyan(`  Style: "${requestBody.style.substring(0, 80)}${requestBody.style.length > 80 ? '...' : ''}"`));
    if (requestBody.prompt) {
      console.log(chalk.cyan(`  Lyrics: "${requestBody.prompt.substring(0, 50)}${requestBody.prompt.length > 50 ? '...' : ''}"`));
    }
    console.log(chalk.gray(`  Model: ${requestBody.model}, Instrumental: ${requestBody.instrumental}`));
    if (negativeTags) {
      console.log(chalk.red(`  Negative: ${negativeTags}`));
    }

    const response = await axios.post(
      `${SUNO_API_BASE}/generate`,
      requestBody,
      {
        headers: {
          'Authorization': `Bearer ${SUNO_API_KEY}`,
          'Content-Type': 'application/json'
        }
      }
    );

    if (response.data.code !== 200) {
      throw new Error(`API Error: ${response.data.msg}`);
    }

    return {
      taskId: response.data.data.taskId,
      status: 'pending',
      promptId: prompt.id,
      prompt: prompt.prompt,
      style: requestBody.style,
      attempt,
      instrumental,
      isManual: prompt.isManual || false
    };
  } catch (error) {
    console.error(chalk.red(`Error: ${error.message}`));
    throw error;
  }
}

// Download MP3
async function downloadMP3(url, filename) {
  // Check if the file exists and append a number if so
  let finalFilename = filename;
  let counter = 1;
  while (fsSync.existsSync(finalFilename)) {
    const ext = path.extname(filename);
    const base = filename.slice(0, -ext.length);
    finalFilename = `${base}_${counter}${ext}`;
    counter++;
    console.log(chalk.yellow(`⚠️ File exists, using: ${path.basename(finalFilename)}`));
  }
  
  const response = await axios.get(url, {
    responseType: 'stream',
    headers: {
      'User-Agent': 'Mozilla/5.0'
    }
  });
  
  const writer = fsSync.createWriteStream(finalFilename);
  response.data.pipe(writer);
  
  return new Promise((resolve, reject) => {
    writer.on('finish', () => resolve(finalFilename));
    writer.on('error', reject);
  });
}

// Process batch - POPRAWIONE
async function processBatch(prompts, model, instrumental, repetitions, outputDir, webhookUrl, negativeTags) {
  const totalJobs = prompts.length * repetitions;
  const jobs = [];
  const completed = [];
  const failed = [];
  
  console.log(chalk.cyan(`\n📊 Processing ${prompts.length} prompts`));
  console.log(chalk.yellow(`Type: ${instrumental ? 'INSTRUMENTAL' : 'WITH VOCALS'}`));
  
  // Submit
  console.log(chalk.yellow('\n🚀 Submitting...'));
  
  for (const prompt of prompts) {
    for (let rep = 1; rep <= repetitions; rep++) {
      try {
        const job = await submitGeneration(prompt, model, instrumental, webhookUrl, negativeTags, rep);
        jobs.push(job);
        console.log(chalk.green(`✓ Submitted ${job.taskId}`));
        await new Promise(resolve => setTimeout(resolve, 1000));
      } catch (error) {
        failed.push({ prompt, error: error.message, attempt: rep });
      }
    }
  }
  
  console.log(chalk.green(`\n✓ Submitted ${jobs.length} tasks`));
  
  // Save
  await savePendingTasks(jobs);
  
  // Poll
  console.log(chalk.yellow('\n⏳ Waiting for completion...'));
  
  let pendingJobs = [...jobs];
  let pollAttempt = 0;
  
  while (pendingJobs.length > 0 && pollAttempt < API_LIMITS.maxPollAttempts) {
    pollAttempt++;
    const stillPending = [];
    
    for (const job of pendingJobs) {
      const status = await checkTaskStatus(job.taskId);
      
      if (status.status === 'completed' && status.songs) {
        for (const [idx, song] of status.songs.entries()) {
          // Safe filename: model_source_prompt_title
          const modelTag = model.replace('_', '');
          const sourceTag = job.isManual ? 'man' : 'csv';
          const promptStart = job.prompt.replace(/[^a-z0-9]/gi, '_').substring(0, 20);
          const safeTitle = (song.title || 'untitled').replace(/[^a-z0-9]/gi, '_').substring(0, 20);
          
          // Max 70 characters total
          const filename = path.join(outputDir, 
            `${modelTag}_${sourceTag}_${promptStart}_${safeTitle}_v${idx+1}.mp3`);
          
          console.log(chalk.blue(`📥 Downloading: ${path.basename(filename)}`));
          const savedAs = await downloadMP3(song.audioUrl, filename);
          completed.push({ ...job, filename: savedAs, version: idx+1, songId: song.id });
          
          // Save the ID to a file
          await saveTaskId(job.taskId, song.id, savedAs);
        }
      } else if (status.status === 'failed') {
        console.log(chalk.red(`✗ Failed: ${job.taskId}`));
        failed.push(job);
      } else {
        stillPending.push(job);
      }
      
      await new Promise(resolve => setTimeout(resolve, 200));
    }
    
    pendingJobs = stillPending;
    await savePendingTasks(pendingJobs);
    
    // Progress
    console.log(chalk.cyan(`\n📊 Poll ${pollAttempt}/${API_LIMITS.maxPollAttempts}`));
    console.log(chalk.green(`  ✓ Completed: ${completed.length}/${totalJobs}`));
    console.log(chalk.red(`  ✗ Failed: ${failed.length}/${totalJobs}`));
    console.log(chalk.yellow(`  ⏳ Pending: ${pendingJobs.length}/${totalJobs}`));
    
    if (pendingJobs.length > 0) {
      await new Promise(resolve => setTimeout(resolve, API_LIMITS.pollInterval));
    }
  }
  
  if (pendingJobs.length === 0) {
    await clearPendingTasks();
  }
  
  return { completed, failed };
}

// Generate music - POPRAWIONE
async function generateMusic() {
  const webhookUrl = 'https://webhook.site/dummy-' + Date.now();
  
  // File selection
  let filename;
  console.log(chalk.cyan('\n📄 Select Input Method'));
  console.log(chalk.gray('─'.repeat(60)));
  const fileOptions = ['main.csv', 'Custom file', '✍️ Manual input (single prompt)'];
  const fileIndex = readlineSync.keyInSelect(fileOptions, 'Choose input:', { cancel: 'Back' });
  
  if (fileIndex === -1) return;
  
  if (fileIndex === 0) {
    filename = 'main.csv';
  } else if (fileIndex === 1) {
    filename = readlineSync.question('Enter filename: ');
  } else if (fileIndex === 2) {
    filename = 'MANUAL_INPUT';
  }
  
  if (filename !== 'MANUAL_INPUT') {
    try {
      await fs.access(filename);
    } catch {
      console.log(chalk.red(`\n❌ File not found: ${filename}`));
      return;
    }
  }
  
  // Read prompts or manual input
  let allPrompts = [];
  
  if (filename === 'MANUAL_INPUT') {
    console.log(chalk.cyan('\n✍️ Manual Prompt Input'));
    console.log(chalk.gray('─'.repeat(60)));
    const manualPrompt = readlineSync.question('Enter your prompt/lyrics (or description): ');
    if (!manualPrompt) {
      console.log(chalk.red('\n❌ No prompt provided'));
      return;
    }
    
    // Dodatkowe opcje dla custom mode
    const style = readlineSync.question('Style (e.g. "tribal atmospheric ambient") or Enter for default: ') 
                  || "atmospheric ambient exploration music";
    const title = readlineSync.question('Title (optional, press Enter to skip): ') 
                  || "Manual Generation";
    
    allPrompts = [{ 
      id: 1, 
      prompt: manualPrompt,
      style: style,
      title: title,
      isManual: true
    }];
    console.log(chalk.green(`✓ Using manual prompt with custom settings`));
  } else {
    console.log(chalk.yellow(`\n📖 Reading ${filename}...`));
    allPrompts = await readPromptsFromCSV(filename);
    console.log(chalk.green(`✓ Found ${allPrompts.length} prompts`));
    
    if (allPrompts.length === 0) {
      console.log(chalk.red('\n❌ No prompts found'));
      return;
    }
    
    // Option to apply a style to all prompts from the CSV
    console.log(chalk.cyan('\n🎨 Style Configuration (for CSV prompts)'));
    console.log(chalk.gray('─'.repeat(60)));
    const globalStyle = readlineSync.question('Style to apply to ALL prompts (e.g. "tribal atmospheric ambient") or Enter to skip: ');
    
    if (globalStyle) {
      // Add the style to every prompt
      allPrompts = allPrompts.map(p => ({
        ...p,
        style: globalStyle
      }));
      console.log(chalk.green(`✓ Applied style "${globalStyle}" to all prompts`));
    }
  }
  
  // NOWE - Pytanie o typ muzyki
  console.log(chalk.cyan('\n🎵 Music Type'));
  console.log(chalk.gray('─'.repeat(60)));
  const instrumental = readlineSync.keyInYN('Generate INSTRUMENTAL music (no vocals)?');
  
  // Negative tags
  console.log(chalk.cyan('\n🚫 Negative Tags'));
  console.log(chalk.gray('─'.repeat(60)));
  const negativeTags = readlineSync.question('Styles to AVOID (e.g. "Heavy Metal, Rap") or Enter to skip: ');
  
  // Model
  console.log(chalk.cyan('\n🎵 Select Model'));
  console.log(chalk.gray('─'.repeat(60)));
  const modelOptions = Object.entries(SUNO_MODELS).map(([key, value]) => 
    `${value.displayName} (Max: ${value.maxDuration})`
  );
  const modelIndex = readlineSync.keyInSelect(modelOptions, 'Choose model:', { cancel: 'Back' });
  if (modelIndex === -1) return;
  const modelChoice = Object.keys(SUNO_MODELS)[modelIndex];
  
  // Range (skip for manual input)
  let startIndex = 1;
  let endIndex = 1;
  let repetitions = 1;
  
  if (filename !== 'MANUAL_INPUT') {
    console.log(chalk.cyan('\n📊 Select Range'));
    console.log(chalk.gray('─'.repeat(60)));
    
    startIndex = readlineSync.questionInt('Start (1-based): ');
    endIndex = readlineSync.questionInt('End: ');
    repetitions = readlineSync.questionInt('Repetitions: ') || 1;
  } else {
    console.log(chalk.cyan('\n📊 Generation Count'));
    console.log(chalk.gray('─'.repeat(60)));
    repetitions = readlineSync.questionInt('How many times to generate this prompt: ') || 1;
  }
  
  // Summary
  const selectedPrompts = allPrompts.slice(startIndex - 1, endIndex);
  const totalGenerations = selectedPrompts.length * repetitions;
  
  console.log(chalk.yellow('\n📋 Summary'));
  console.log(chalk.gray('─'.repeat(60)));
  console.log(chalk.white(`  Type: ${instrumental ? 'INSTRUMENTAL' : 'WITH VOCALS'}`));
  console.log(chalk.white(`  Model: ${SUNO_MODELS[modelChoice].displayName}`));
  console.log(chalk.white(`  Prompts: ${selectedPrompts.length}`));
  console.log(chalk.white(`  Total: ${totalGenerations}`));
  
  const proceed = readlineSync.keyInYN('\nProceed?');
  if (!proceed) return;
  
  // Process
  const outputDir = './suno_music';
  await ensureDirectory(outputDir);
  
  const { completed, failed } = await processBatch(
    selectedPrompts, 
    modelChoice,
    instrumental,  // PRZEKAZUJEMY PARAMETR
    repetitions, 
    outputDir, 
    webhookUrl,
    negativeTags
  );
  
  console.log(chalk.green('\n✅ Done!'));
  console.log(chalk.green(`  Success: ${completed.length}`));
  console.log(chalk.red(`  Failed: ${failed.length}`));
}

// Main
async function main() {
  try {
    printBanner();
    
    if (!SUNO_API_KEY || SUNO_API_KEY === 'YOUR_SUNO_API_KEY' || SUNO_API_KEY === 'REDACTED') {
      console.log(chalk.red('\n⚠️  Suno API key is not set!'));
      console.log(chalk.yellow('   Option 1: set the SUNO_API_KEY environment variable, or'));
      console.log(chalk.yellow('   Option 2: edit the SUNO_API_KEY constant near the top of this file.'));
      console.log(chalk.gray('   Get an API key from your provider at: https://sunoapi.org\n'));
      process.exit(1);
    }
    
    while (true) {
      const choice = await mainMenu();
      
      switch (choice) {
        case 0:
          await generateMusic();
          break;
        case 1:
          await recoveryMode();
          break;
        case 2:
          await browseGeneratedFiles();
          break;
        case 3:
          await configureSettings();
          break;
        case -1:
          console.log(chalk.yellow('\nBye!'));
          process.exit(0);
      }
      
      console.log('\nPress Enter...');
      readlineSync.question();
    }
    
  } catch (error) {
    console.error(chalk.red('\n❌ Error:'), error.message);
    process.exit(1);
  }
}

main().catch(console.error);