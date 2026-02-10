const fs = require('fs');
const path = require('path');
const FormData = require('form-data');

class GroqTranscriptionProvider {
  constructor({ apiKey = null } = {}) {
    this.apiKey = apiKey || process.env.GROQ_API_KEY || '';
    this.apiUrl = 'https://api.groq.com/openai/v1/audio/transcriptions';
  }

  async transcribe(filePath) {
    if (!this.apiKey) {
      console.warn('Groq API key not configured for transcription');
      return '';
    }

    const resolved = path.resolve(filePath);
    if (!fs.existsSync(resolved)) {
      console.error(`Audio file not found: ${filePath}`);
      return '';
    }

    try {
      const form = new FormData();
      form.append('file', fs.createReadStream(resolved));
      form.append('model', 'whisper-large-v3');

      const response = await fetch(this.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...form.getHeaders()
        },
        body: form
      });

      if (!response.ok) {
        const text = await response.text();
        console.error(`Groq transcription error: ${response.status} ${text}`);
        return '';
      }

      const data = await response.json();
      return data.text || '';
    } catch (error) {
      console.error(`Groq transcription error: ${error}`);
      return '';
    }
  }
}

module.exports = {
  GroqTranscriptionProvider
};
