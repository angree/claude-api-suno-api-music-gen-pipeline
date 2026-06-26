// recovery_tool.js - NO JSON FILES AT ALL
import axios from 'axios';
import readlineSync from 'readline-sync';
import chalk from 'chalk';
import fs from 'fs';
import https from 'https';

// Suno API key. Provide it via the SUNO_API_KEY environment variable,
// or paste it between the quotes below.
const SUNO_API_KEY = process.env.SUNO_API_KEY || 'YOUR_SUNO_API_KEY';
const SUNO_API_BASE = 'https://api.sunoapi.org';

// Check a task by ID using the record-info endpoint
async function checkTask(taskId) {
  try {
    console.log(chalk.yellow(`\nChecking task: ${taskId}`));
    
    const response = await axios.get(
      `${SUNO_API_BASE}/api/v1/generate/record-info?taskId=${taskId}`,
      {
        headers: {
          'Authorization': `Bearer ${SUNO_API_KEY}`
        }
      }
    );
    
    console.log(chalk.gray('Response code:', response.data.code));
    
    if (response.data.code === 200) {
      const data = response.data.data;
      console.log(chalk.cyan('Status:', data.status));
      
      if (data.status === 'SUCCESS' && data.response && data.response.sunoData) {
        console.log(chalk.green('✅ GOTOWE!'));
        
        for (const song of data.response.sunoData) {
          console.log(chalk.blue(`\n🎵 ${song.title}`));
          console.log(`  ID: ${song.id}`);
          console.log(`  Duration: ${song.duration}s`);
          console.log(`  Audio URL: ${song.audioUrl}`);
          
          const download = readlineSync.keyInYN('Download?');
          if (download) {
            const filename = `${song.id}_${song.title.replace(/[^a-z0-9]/gi, '_')}.mp3`;
            await downloadFile(song.audioUrl, `./suno_music/${filename}`);
            console.log(chalk.green(`✓ Downloaded: ${filename}`));
          }
        }
      } else if (data.status === 'PENDING' || data.status === 'TEXT_SUCCESS' || data.status === 'FIRST_SUCCESS') {
        console.log(chalk.yellow('⏳ Still generating...'));
      } else if (data.status === 'FAILED' || data.errorCode) {
        console.log(chalk.red('❌ Error:', data.errorMessage || data.status));
      } else {
        console.log(chalk.gray('Unknown status:', data.status));
      }
    } else {
      console.log(chalk.red('API Error:', response.data.msg));
    }
    
  } catch (error) {
    console.log(chalk.red('Error:', error.message));
  }
}

// Download a file
async function downloadFile(url, filepath) {
  // Create the directory if it doesn't exist
  const dir = filepath.substring(0, filepath.lastIndexOf('/'));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  
  return new Promise((resolve, reject) => {
    const file = fs.createWriteStream(filepath);
    https.get(url, (response) => {
      response.pipe(file);
      file.on('finish', () => {
        file.close();
        resolve();
      });
    }).on('error', reject);
  });
}

// MAIN
async function main() {
  console.log(chalk.magenta('\n🎶 SUNO RECOVERY - API ONLY 🎶\n'));
  
  if (!SUNO_API_KEY || SUNO_API_KEY === 'YOUR_SUNO_API_KEY' || SUNO_API_KEY === 'REDACTED') {
    console.log(chalk.red('\n⚠️  Suno API key is not set! Set the SUNO_API_KEY environment'));
    console.log(chalk.red('   variable, or edit the SUNO_API_KEY constant at the top of this file.\n'));
    return;
  }
  
  while (true) {
    console.log(chalk.cyan('\n═════════════════════════════════'));
    console.log(chalk.yellow('Enter a task ID (or "exit" to quit)'));
    console.log(chalk.gray('Example: 5c79xxxx-xxxx-xxxx-xxxx-xxxxxxxxbe8e'));
    
    const taskId = readlineSync.question('\nTask ID: ');
    
    if (taskId.toLowerCase() === 'exit') break;
    
    if (taskId) {
      await checkTask(taskId);
    }
  }
}

main();