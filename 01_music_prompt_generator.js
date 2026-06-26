// music_prompt_generator.js
import Anthropic from '@anthropic-ai/sdk';
import fs from 'fs/promises';
import readlineSync from 'readline-sync';
import chalk from 'chalk';

// ============= CONFIGURATION =============
// Anthropic (Claude) API key. Provide it via the ANTHROPIC_API_KEY environment
// variable, or paste it between the quotes below (replacing the placeholder).
// Get a key at: https://console.anthropic.com/settings/keys
const API_KEY = process.env.ANTHROPIC_API_KEY || 'YOUR_ANTHROPIC_API_KEY';

// Error handling defaults
let MAX_RETRIES = 3;
let RETRY_DELAY_SECONDS = 10;

// Model configurations with cost estimates
const MODELS = {
  'haiku': {
    name: 'claude-3-haiku-20240307',
    displayName: 'Claude 3 Haiku (Fast & Cheapest)',
    costPerMillion: { input: 0.25, output: 1.25 },
    maxTokens: 4096
  },
  'haiku2': {
    name: 'claude-3-5-haiku-20241022',
    displayName: 'Claude 3.5 Haiku (Fast & Cheap)',
    costPerMillion: { input: 0.80, output: 4.0 },
    maxTokens: 8192
  },
  'sonnet': {
    name: 'claude-3-5-sonnet-20241022',
    displayName: 'Claude 3.5 Sonnet (Balanced)',
    costPerMillion: { input: 3.00, output: 15.00 },
    maxTokens: 8192
  },
  'opus': {
    name: 'claude-3-opus-20240229',
    displayName: 'Claude 3 Opus (Most Capable)',
    costPerMillion: { input: 15.00, output: 75.00 },
    maxTokens: 4096
  }
};

// Cosmic music prompt examples
const COSMIC_MUSIC_EXAMPLES = [
  "space strategy soundtrack music, atmospheric ambient. exploration music, tribal",
  "eve online game title music, atmospheric ambient. exploration music, tribal",
  "world of warcraft space exploration music, tribal, atmospheric ambient. (Exclude bases, snares)",
  "world of warcraft intense space exploration music, tribal. slow space strange background ambient melody joining. atmospheric ambient (Exclude bases, snares)",
  "world of warcraft space exploration music, tribal. slow space strange background ambient melody joining. (Exclude bases, snares)",
  "world of warcraft space exploration music, tribal. drums start with the beginning of the song, slow space strange background ambient melody joining slightly later. atmospheric ambient (Exclude bases, snares)",
  "world of warcraft space exploration music, tribal, atmospheric ambient. (Exclude bases, snares)",
  "starcraft space exploration music, tribal drums, ethereal ambient atmosphere",
  "mass effect space exploration music, tribal percussion, cosmic ambient soundscape",
  "elite dangerous space soundtrack, tribal rhythms, atmospheric exploration music"
];

// Calculate cost estimate
function calculateCost(model, count) {
  const m = MODELS[model];
  const estimatedTokens = { input: 800, output: 300 };
  const inputCost = (estimatedTokens.input / 1000000) * m.costPerMillion.input;
  const outputCost = (estimatedTokens.output / 1000000) * m.costPerMillion.output;
  return (inputCost + outputCost) * count;
}

// Print banner
function printBanner() {
  console.clear();
  console.log(chalk.cyan('═══════════════════════════════════════════════════════'));
  console.log(chalk.cyan.bold('        🎵 MUSIC PROMPT GENERATOR v1.0 🎵         '));
  console.log(chalk.cyan('═══════════════════════════════════════════════════════'));
  console.log();
}

// Generate prompts
async function generatePrompts(anthropic, model, instructions, diversity, requiredTerms, count, startId = 1) {
  console.log(chalk.yellow('\n📝 Starting Generation Process...'));
  
  let allPrompts = [];
  let remainingCount = count;
  let batchNumber = 1;
  const maxBatchSize = 20;
  let currentId = startId;
  
  while (remainingCount > 0) {
    const batchSize = Math.min(remainingCount, maxBatchSize);
    console.log(chalk.blue(`\n🚀 Generating batch ${batchNumber} (${batchSize} prompts)...`));
    
    let retryCount = 0;
    let success = false;
    
    while (!success) {
      try {
        let systemPrompt = `You are a creative music prompt generator. `;
        
        if (instructions.useCosmicPresets) {
          systemPrompt += `Generate music prompts for cosmic/space themed music based on these examples:\n`;
          COSMIC_MUSIC_EXAMPLES.forEach(ex => {
            systemPrompt += `- ${ex}\n`;
          });
          systemPrompt += `\nDiversity level: ${diversity}% (100% means very similar to examples, 25% means only 25% similar with more experimentation)\n`;
        } else {
          systemPrompt += instructions.customInstructions + '\n';
        }
        
        if (requiredTerms) {
          systemPrompt += `\nIMPORTANT: Every prompt MUST include these terms: "${requiredTerms}"\n`;
        }
        
        systemPrompt += `\nGenerate EXACTLY ${batchSize} unique music prompts.
Return them as a CSV with columns: id,prompt
Start numbering from ${currentId}.
Make each prompt unique and creative while following the diversity guidelines.

Return ONLY the CSV data, no additional text or formatting.`;

        const response = await anthropic.messages.create({
          model: MODELS[model].name,
          max_tokens: MODELS[model].maxTokens,
          temperature: 0.9,
          system: systemPrompt,
          messages: [
            {
              role: 'user',
              content: `Generate ${batchSize} creative music prompts as specified.`
            }
          ]
        });
        
        const content = response.content[0].text;
        const lines = content.trim().split('\n');
        
        // Parse CSV (skip header if present)
        const startLine = lines[0].toLowerCase().includes('id,prompt') ? 1 : 0;
        
        for (let i = startLine; i < lines.length; i++) {
          const line = lines[i].trim();
          if (!line) continue;
          
          const match = line.match(/^(\d+),(.+)$/);
          if (match) {
            const [_, id, prompt] = match;
            allPrompts.push({
              id: parseInt(id),
              prompt: prompt.trim().replace(/^"/, '').replace(/"$/, '')
            });
          }
        }
        
        // Update currentId for next batch
        if (allPrompts.length > 0) {
          currentId = allPrompts[allPrompts.length - 1].id + 1;
        }
        
        console.log(chalk.green(`✓ Generated ${Math.min(batchSize, lines.length - startLine)} prompts`));
        
        remainingCount -= batchSize;
        batchNumber++;
        success = true;
        
        if (remainingCount > 0) {
          await new Promise(resolve => setTimeout(resolve, 1000));
        }
        
      } catch (error) {
        retryCount++;
        console.error(chalk.red(`\n❌ Error: ${error.message}`));
        
        if (retryCount <= MAX_RETRIES) {
          console.log(chalk.yellow(`🔄 Retrying... (Attempt ${retryCount}/${MAX_RETRIES})`));
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_SECONDS * 1000));
        } else {
          console.log(chalk.red('Max retries reached. Aborting...'));
          return allPrompts;
        }
      }
    }
  }
  
  return allPrompts;
}

// Save prompts to CSV
async function savePromptsToCSV(prompts, filename, append = false) {
  let csvContent = '';
  
  if (!append || !(await fs.access(filename).then(() => true).catch(() => false))) {
    csvContent = 'id,prompt\n';
  }
  
  prompts.forEach(p => {
    // Escape quotes in prompt
    const escapedPrompt = p.prompt.replace(/"/g, '""');
    csvContent += `${p.id},"${escapedPrompt}"\n`;
  });
  
  if (append) {
    await fs.appendFile(filename, csvContent);
  } else {
    await fs.writeFile(filename, csvContent);
  }
}

// Main function
async function main() {
  try {
    printBanner();
    
    // Check API key
    if (!API_KEY || API_KEY === 'YOUR_ANTHROPIC_API_KEY' || API_KEY === 'REDACTED') {
      console.log(chalk.red('\n⚠️  Anthropic (Claude) API key is not set!'));
      console.log(chalk.yellow('   Option 1: set the ANTHROPIC_API_KEY environment variable, or'));
      console.log(chalk.yellow('   Option 2: edit the API_KEY constant near the top of this file.'));
      console.log(chalk.gray('   Get a key at: https://console.anthropic.com/settings/keys\n'));
      process.exit(1);
    }
    
    const anthropic = new Anthropic({ apiKey: API_KEY });
    
    // Select model
    console.log(chalk.cyan('🤖 Select Claude Model'));
    console.log(chalk.gray('─'.repeat(60)));
    const modelOptions = Object.entries(MODELS).map(([key, value]) => {
      const cost = calculateCost(key, 1);
      return `${value.displayName} (~$${cost.toFixed(5)}/prompt)`;
    });
    const modelIndex = readlineSync.keyInSelect(modelOptions, 'Choose model:', { cancel: 'Exit' });
    if (modelIndex === -1) process.exit(0);
    const modelChoice = Object.keys(MODELS)[modelIndex];
    
    // Ask about cosmic music
    console.log(chalk.cyan('\n🎵 Music Type Configuration'));
    console.log(chalk.gray('─'.repeat(60)));
    const useCosmicPresets = readlineSync.keyInYN('Generate cosmic/space themed music prompts?');
    
    let instructions = { useCosmicPresets };
    
    if (!useCosmicPresets) {
      console.log(chalk.yellow('\nProvide instructions for music generation:'));
      console.log(chalk.gray('(Describe the style, genre, mood, instruments, etc.)'));
      const customInstructions = readlineSync.question('Instructions: ');
      instructions.customInstructions = customInstructions;
    }
    
    // Ask about diversity
    console.log(chalk.cyan('\n🎨 Prompt Diversity'));
    console.log(chalk.gray('─'.repeat(60)));
    console.log(chalk.yellow('100 = Nearly identical to source prompts'));
    console.log(chalk.yellow('50 = Moderate variation'));
    console.log(chalk.yellow('25 = Maximum creativity and experimentation'));
    
    let diversity;
    while (true) {
      diversity = readlineSync.questionInt('Diversity level (25-100): ');
      if (diversity >= 25 && diversity <= 100) break;
      console.log(chalk.red('Please enter a number between 25 and 100'));
    }
    
    // Ask about required terms
    console.log(chalk.cyan('\n📌 Required Terms'));
    console.log(chalk.gray('─'.repeat(60)));
    const requiredTerms = readlineSync.question('Terms that must be in every prompt (or press Enter to skip): ');
    
    // Number of prompts
    console.log(chalk.cyan('\n📊 Generation Settings'));
    console.log(chalk.gray('─'.repeat(60)));
    let count;
    while (true) {
      count = readlineSync.questionInt('Number of prompts to generate: ');
      if (count >= 1) break;
      console.log(chalk.red('Please enter a positive number'));
    }
    
    // File saving options
    console.log(chalk.cyan('\n💾 Save Options'));
    console.log(chalk.gray('─'.repeat(60)));
    const saveOptions = [
      'main.csv (append - add to end)', 
      'main.csv (continue - auto-increment IDs)',
      'Custom file (new)'
    ];
    const saveIndex = readlineSync.keyInSelect(saveOptions, 'Save to:', { cancel: false });
    
    let filename = 'main.csv';
    let append = false;
    let continueMode = false;
    let startId = 1;
    
    if (saveIndex === 0) {
      // Append mode - just add to end
      append = true;
    } else if (saveIndex === 1) {
      // Continue mode - read last ID and continue from there
      append = true;
      continueMode = true;
      
      // Try to read existing file to get last ID
      try {
        const existingContent = await fs.readFile('main.csv', 'utf-8');
        const lines = existingContent.trim().split('\n');
        if (lines.length > 1) {
          const lastLine = lines[lines.length - 1];
          const match = lastLine.match(/^(\d+),/);
          if (match) {
            startId = parseInt(match[1]) + 1;
            console.log(chalk.yellow(`  ℹ️  Continuing from ID: ${startId}`));
          }
        }
      } catch (err) {
        console.log(chalk.yellow('  ℹ️  File not found, starting from ID: 1'));
      }
    } else if (saveIndex === 2) {
      const timestamp = new Date().toISOString().replace(/[:.]/g, '').slice(0, 15);
      filename = `music_${timestamp}.csv`;
      append = false;
    }
    
    // Cost estimate
    const estimatedCost = calculateCost(modelChoice, count);
    console.log(chalk.yellow('\n💰 Cost Estimate'));
    console.log(chalk.gray('─'.repeat(60)));
    console.log(chalk.white(`  Model: ${MODELS[modelChoice].displayName}`));
    console.log(chalk.white(`  Prompts: ${count}`));
    console.log(chalk.green(`  Estimated cost: $${estimatedCost.toFixed(4)}`));
    
    const proceed = readlineSync.keyInYN('\nProceed with generation?');
    if (!proceed) {
      console.log(chalk.yellow('Generation cancelled.'));
      process.exit(0);
    }
    
    // Generate prompts
    const prompts = await generatePrompts(anthropic, modelChoice, instructions, diversity, requiredTerms, count, startId);
    
    if (prompts.length > 0) {
      // Save to file
      await savePromptsToCSV(prompts, filename, append);
      
      console.log(chalk.green('\n✅ Generation Complete!'));
      console.log(chalk.gray('─'.repeat(60)));
      console.log(chalk.white(`  📄 File saved: ${chalk.cyan(filename)}`));
      console.log(chalk.white(`  📊 Prompts generated: ${chalk.cyan(prompts.length)}`));
      console.log(chalk.green(`  💵 Actual cost: ~$${(estimatedCost * prompts.length / count).toFixed(4)}`));
    } else {
      console.log(chalk.red('\n❌ No prompts generated'));
    }
    
  } catch (error) {
    console.error(chalk.red('\n❌ Error:'), error.message);
    process.exit(1);
  }
}

// Run the program
main().catch(console.error);