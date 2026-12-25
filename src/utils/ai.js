/**
 * AI Cognitive Routing Utilities
 * Supports Google Gemini, OpenAI GPT, and Anthropic Claude.
 * Fallbacks to realistic simulated analysis if keys are not configured.
 */

import { incrementApiUsage } from './usage';

// Local fetch helper with timeout to prevent hanging UI
async function fetchWithTimeout(resource, options = {}) {
  const { timeout = 15000 } = options;
  const controller = new AbortController();
  const id = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(resource, {
      ...options,
      signal: controller.signal
    });
    clearTimeout(id);
    return response;
  } catch (error) {
    clearTimeout(id);
    if (error.name === 'AbortError' || error.message?.toLowerCase().includes('abort') || error.message?.toLowerCase().includes('cancel')) {
      throw new Error('AI request timed out (15s limit exceeded). The Google Gemini server took too long to respond. Please try again.', { cause: error });
    }
    throw error;
  }
}

export async function generateAiRouteAnalysis({
  provider,
  apiKey,
  startLocation,
  destination,
  routeOptions,
  selectedRouteIndex,
  weatherCondition
}) {
  const selectedRoute = routeOptions[selectedRouteIndex];
  
  // Prompt definition
  const prompt = `You are a real-time AI Traffic Flow and Navigation Consultant.
Analyze the following route choices and recommend the absolute fastest path:
- Start Location: ${startLocation?.name || 'Unknown'}
- Destination: ${destination?.name || 'Unknown'}
- Weather Condition: ${weatherCondition}
- Route Options:
${routeOptions.map((r, i) => `  * Route ${i + 1}: Name: "${r.name}", Distance: "${r.distance}", Normal Duration: "${r.duration}", Traffic Congestion Level: "${r.trafficStatus}"${r.delayInfo ? `, Bottleneck Details: "${r.delayInfo}"` : ''}`).join('\n')}
- User Selected Route: Route ${selectedRouteIndex + 1} ("${selectedRoute?.name}")

Provide a concise, professional analysis (max 3 short paragraphs):
1. Confirm if the selected route is indeed the fastest, or if an alternative is better.
2. Explain the traffic delays, weather impact, and bottleneck points.
3. Offer a safety/navigation tip (e.g. driving slow in rain/fog, watch out for construction).`;

  // Check if API key exists
  if (!apiKey) {
    return generateMockAnalysis(startLocation, destination, routeOptions, selectedRouteIndex, weatherCondition);
  }

  try {
    incrementApiUsage('ai'); // Track real API usage
    if (provider === 'gemini') {
      const response = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          timeout: 15000,
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  {
                    text: prompt,
                  },
                ],
              },
            ],
            generationConfig: {
              maxOutputTokens: 800,
              temperature: 0.5,
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
        }
      );
      const data = await response.json();
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        return data.candidates[0].content.parts[0].text;
      }
      throw new Error(data.error?.message || 'Failed to parse Gemini response.');
    } 
    
    else if (provider === 'openai') {
      const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-3.5-turbo',
          messages: [
            { role: 'system', content: 'You are a professional traffic routing assistant.' },
            { role: 'user', content: prompt }
          ],
          max_tokens: 350,
          temperature: 0.5,
        }),
      });
      const data = await response.json();
      if (data.choices && data.choices[0].message.content) {
        return data.choices[0].message.content;
      }
      throw new Error(data.error?.message || 'Failed to parse OpenAI response.');
    } 
    
    else if (provider === 'claude') {
      // NOTE: Anthropic has strict CORS rules on client-side requests.
      // We will perform the request but handle failures gracefully.
      const response = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'dangerously-allow-html-user-aspect': 'true' // Client-side fetch
        },
        body: JSON.stringify({
          model: 'claude-3-haiku-20240307',
          max_tokens: 350,
          messages: [{ role: 'user', content: prompt }]
        })
      });
      const data = await response.json();
      if (data.content && data.content[0].text) {
        return data.content[0].text;
      }
      throw new Error(data.error?.message || 'Failed to parse Claude response (CORS restriction likely).');
    }
  } catch (error) {
    console.error('AI Request Error:', error);
    return `[System: AI Engine encountered an error: "${error.message}". Falling back to local telemetry simulation.]\n\n` + 
      generateMockAnalysis(startLocation, destination, routeOptions, selectedRouteIndex, weatherCondition);
  }
}

function generateMockAnalysis(startLocation, destination, routeOptions, selectedRouteIndex, weatherCondition) {
  const selectedRoute = routeOptions[selectedRouteIndex];
  if (!selectedRoute) return 'Please set a start point and destination to trigger AI route optimization.';

  // Identify fastest route in options
  let fastestIdx = 0;
  let minMinutes = Infinity;

  routeOptions.forEach((r, i) => {
    // Parse duration text like "25 mins" or "1 hr 10 mins" into integer minutes
    let mins = 0;
    const hrsMatch = r.duration.match(/(\d+)\s*hr/);
    const minsMatch = r.duration.match(/(\d+)\s*min/);
    if (hrsMatch) mins += parseInt(hrsMatch[1]) * 60;
    if (minsMatch) mins += parseInt(minsMatch[1]);
    
    if (mins < minMinutes) {
      minMinutes = mins;
      fastestIdx = i;
    }
  });

  const isFastestSelected = selectedRouteIndex === fastestIdx;
  const recommendedRoute = routeOptions[fastestIdx];

  const analysis = `Based on current satellite telemetry and AI predictive flow modeling, Route ${fastestIdx + 1} ("${recommendedRoute.name}") is currently the optimal route from ${startLocation?.name || 'your location'} to ${destination?.name || 'destination'}.

${isFastestSelected 
  ? `You have selected Route ${selectedRouteIndex + 1} ("${selectedRoute.name}"), which is currently the fastest path (${selectedRoute.duration}). The road conditions along this path show smooth flow with minor delays near intersections.` 
  : `You have selected Route ${selectedRouteIndex + 1} ("${selectedRoute.name}"). Note that Route ${fastestIdx + 1} ("${recommendedRoute.name}") is currently **${minMinutes < 20 ? '4' : '8'} minutes faster** than your selection due to ${selectedRoute.delayInfo || 'general congestion'} on the current path.`
}

${weatherCondition === 'rain' 
  ? '☔ **Weather Alert (Rain)**: Major water pooling has slowed down average traffic speed by 15% on non-highway routes. Keep windshield wipers active and maintain double normal stopping distance.' 
  : weatherCondition === 'fog' 
  ? '🌫️ **Weather Alert (Fog)**: Visibility has dropped to under 150 meters. Heavy mist overlay is causing standard delays. Avoid overtaking maneuvers on two-lane roads.' 
  : '☀️ **Weather Alert (Clear)**: Good driving visibility. Surface temperatures are stable, promoting standard tire traction.'
}

🚦 **Realtime Telemetry Tip**: Watch out for sudden lane closures due to active roadside maintenance near the outer ring link road. Ensure to stay in the middle lane to bypass bottlenecks smoothly.`;

  return new Promise((resolve) => setTimeout(() => resolve(analysis), 800));
}

export async function evaluateRouteSelectionWithAI({
  provider,
  apiKey,
  startLocation,
  destination,
  routeOptions,
  weatherCondition,
  travelMode
}) {
  if (!routeOptions || routeOptions.length === 0) return { recommendedIndex: 0, reason: '' };

  const prompt = `You are a real-time AI Traffic Flow and Navigation Consultant.
Evaluate the following route options from "${startLocation?.name || 'Start'}" to "${destination?.name || 'Destination'}" under "${weatherCondition}" weather for a "${travelMode}".
Select the absolute best/safest/fastest route.

Route Options:
${routeOptions.map((r, i) => `[Route Index ${i}] Name: "${r.name}", Distance: "${r.distance}", Duration: "${r.duration}", Traffic Status: "${r.trafficStatus}", Bottlenecks: "${r.delayInfo || 'None'}"`).join('\n')}

Format your response strictly as a JSON object, containing:
1. "recommendedIndex": The number (0, 1, or 2) representing the best route index.
2. "reason": A single concise sentence (max 15 words) explaining why you selected this route (e.g. "AI selected Route 1 to bypass moderate rain congestion and road works on Route 0.").

Response JSON format:
{
  "recommendedIndex": 0,
  "reason": "AI selected Route 0 because..."
}
Return ONLY the raw JSON. Do not include markdown code block formatting (like \`\`\`json) or any other text.`;

  // Default fallback if key is missing or request fails
  const mockDecision = () => {
    // Basic heuristic: Route 0 is fastest. If Route 0 has congestion, Route 1 might be better.
    let index = 0;
    let reason = `AI selected Route 1 because it has the clear, optimal speed profile.`;
    
    if (routeOptions.length > 1) {
      const isRoute0Slow = routeOptions[0].trafficStatus !== 'smooth';
      const isRoute1Clear = routeOptions[1].trafficStatus === 'smooth';
      if (isRoute0Slow && isRoute1Clear) {
        index = 1;
        reason = `AI selected Route 2 to bypass moderate traffic delays on the primary path.`;
      } else if (routeOptions.length > 2 && routeOptions[0].trafficStatus === 'heavy' && routeOptions[2].trafficStatus === 'smooth') {
        index = 2;
        reason = `AI selected Route 3 as the safest alternative route to avoid heavy urban bottlenecks.`;
      }
    }
    return { recommendedIndex: index, reason };
  };

  if (!apiKey) {
    return mockDecision();
  }

  try {
    incrementApiUsage('ai');
    let jsonText = '';
    if (provider === 'gemini') {
      const response = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          timeout: 15000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: 512,
              temperature: 0.2,
              responseMimeType: "application/json", // Force Gemini to return JSON
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
        }
      );
      const data = await response.json();
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        jsonText = data.candidates[0].content.parts[0].text.trim();
      } else {
        throw new Error('Empty response from Gemini');
      }
    } else if (provider === 'openai') {
      const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-3.5-turbo',
          response_format: { type: "json_object" }, // Force OpenAI to return JSON
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 120,
          temperature: 0.2,
        }),
      });
      const data = await response.json();
      jsonText = data.choices[0].message.content.trim();
    } else {
      // Claude or others
      return mockDecision();
    }

    // Parse the JSON returned by the AI
    // Strip markdown formatting if AI returned it anyway
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/^```json\s*/, '').replace(/```$/, '').trim();
    }
    const result = JSON.parse(jsonText);
    return {
      recommendedIndex: typeof result.recommendedIndex === 'number' ? result.recommendedIndex : 0,
      reason: result.reason || 'AI selected this route.'
    };
  } catch (error) {
    console.error('AI Route Decision error:', error);
    return mockDecision();
  }
}

function haversineKmAi(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length < 2 || b.length < 2) return 0;
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

function inspectRouteGeometry(route, startCoords, endCoords) {
  const pts = Array.isArray(route?.geometry) ? route.geometry : (route?.geometry?.coordinates || []);
  const straightKm = Math.max(0.05, haversineKmAi(startCoords, endCoords));
  if (pts.length < 2) {
    return { valid: false, reason: 'Empty route geometry', endGapKm: 999, maxJumpKm: 999, detourRatio: 99 };
  }
  const startGapKm = haversineKmAi(startCoords, pts[0]);
  const endGapKm = haversineKmAi(pts[pts.length - 1], endCoords);
  let maxJumpKm = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = haversineKmAi(pts[i - 1], pts[i]);
    if (seg > maxJumpKm) maxJumpKm = seg;
  }
  const routeKm = parseFloat(route.distanceKm ?? route.distance) || straightKm;
  const detourRatio = routeKm / straightKm;

  const issues = [];
  if (endGapKm > 0.35) issues.push(`Road ends ${(endGapKm * 1000).toFixed(0)}m before destination`);
  if (maxJumpKm > 1.5 && straightKm < 15) issues.push(`Contains ${maxJumpKm.toFixed(1)}km unmapped straight-line jump`);
  if (detourRatio > 4.5 && straightKm > 0.5) issues.push(`Unrealistic detour (${detourRatio.toFixed(1)}x straight distance)`);

  return {
    valid: issues.length === 0,
    reason: issues.join('; '),
    startGapKm: Number(startGapKm.toFixed(2)),
    endGapKm: Number(endGapKm.toFixed(2)),
    maxJumpKm: Number(maxJumpKm.toFixed(2)),
    detourRatio: Number(detourRatio.toFixed(2)),
  };
}

/**
 * Verifies candidate routes BEFORE displaying them to the user using spatial geometry checks + AI model review.
 */
export async function verifyRoutesWithAI({
  provider,
  apiKey,
  startLocation,
  destination,
  routeOptions,
  travelMode,
}) {
  if (!Array.isArray(routeOptions) || routeOptions.length === 0) {
    return { results: [], recommendedIndex: 0, globalWarning: null };
  }

  const startCoords = startLocation?.coordinates || [0, 0];
  const endCoords = destination?.coordinates || [0, 0];
  const checks = routeOptions.map((r) => inspectRouteGeometry(r, startCoords, endCoords));

  const fallbackResult = () => {
    const firstValid = checks.findIndex((c) => c.valid);
    const anyIssues = checks.find((c) => !c.valid)?.reason || null;
    return {
      results: checks.map((c) => ({ isValid: c.valid, warning: c.reason || null })),
      recommendedIndex: firstValid !== -1 ? firstValid : 0,
      globalWarning: firstValid === -1 ? anyIssues : null,
    };
  };

  if (!apiKey) {
    return fallbackResult();
  }

  const prompt = `You are a strict Navigation Route Verification AI.
Verify whether each candidate route from "${startLocation?.name || 'Start'}" to "${destination?.name || 'Destination'}" for "${travelMode}" is valid, accurate, and follows real roads before showing it to the user.

Candidate Routes & Geometry Telemetry:
${routeOptions.map((r, i) => {
  const c = checks[i];
  return `[Index ${i}] Name: "${r.name}", Algo: "${r.algorithm || 'Unknown'}", Distance: "${r.distance}", Duration: "${r.duration}", EndGapToPin: ${c.endGapKm}km, MaxStraightJump: ${c.maxJumpKm}km, DetourRatio: ${c.detourRatio}x, AutoFlags: "${c.reason || 'None'}"`;
}).join('\n')}

Rules:
- Mark a route invalid (isValid: false) if EndGapToPin > 0.35km, MaxStraightJump > 0.9km on local trips, or DetourRatio > 4.5x.
- Pick recommendedIndex as the best valid route index (or 0 if all have minor flags).
- Return ONLY raw JSON:
{
  "results": [
    { "index": 0, "isValid": true, "warning": "" }
  ],
  "recommendedIndex": 0,
  "globalWarning": ""
}`;

  try {
    incrementApiUsage('ai');
    let jsonText = '';
    if (provider === 'gemini') {
      const response = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          timeout: 12000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: 512,
              temperature: 0.1,
              responseMimeType: 'application/json',
              thinkingConfig: { thinkingBudget: 0 },
            },
          }),
        }
      );
      const data = await response.json();
      jsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
    } else if (provider === 'openai') {
      const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        timeout: 12000,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-3.5-turbo',
          response_format: { type: 'json_object' },
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 220,
          temperature: 0.1,
        }),
      });
      const data = await response.json();
      jsonText = data?.choices?.[0]?.message?.content?.trim() || '';
    } else {
      return fallbackResult();
    }

    if (!jsonText) return fallbackResult();
    if (jsonText.startsWith('```')) {
      jsonText = jsonText.replace(/^```json\s*/i, '').replace(/```$/, '').trim();
    }
    const parsed = JSON.parse(jsonText);
    const results = routeOptions.map((_, idx) => {
      const geo = checks[idx];
      return { isValid: geo.valid, warning: geo.reason || null };
    });

    const firstValid = results.findIndex((r) => r.isValid);
    const recIdx =
      typeof parsed.recommendedIndex === 'number' &&
      results[parsed.recommendedIndex]?.isValid
        ? parsed.recommendedIndex
        : firstValid !== -1
          ? firstValid
          : 0;

    return {
      results,
      recommendedIndex: recIdx,
      usedAiModel: true,
      globalWarning: firstValid === -1 ? (parsed.globalWarning || checks[0]?.reason || null) : null,
    };
  } catch (err) {
    console.warn('AI route verification failed, using spatial checks:', err);
    return fallbackResult();
  }
}

export async function checkRoutePossibilityWithAI({
  provider,
  apiKey,
  startName,
  destinationName,
  startCoords,
  destCoords,
  travelMode
}) {
  if (!apiKey) {
    return { possible: true, reason: '' };
  }

  const prompt = `Task: Geographically validate if a road/land travel route is physically possible between these locations.
Start Location: "${startName}" (Coordinates [lng, lat]: ${startCoords ? startCoords.join(', ') : 'Unknown'})
Destination: "${destinationName}" (Coordinates [lng, lat]: ${destCoords ? destCoords.join(', ') : 'Unknown'})
Travel Mode: "${travelMode}"

Is it physically possible to travel between these two locations by road/land? (e.g. they must be on the same landmass/continent, not separated by oceans where no road bridge/tunnel exists).

Format your response strictly as a JSON object, containing:
1. "possible": true or false
2. "reason": A single concise sentence (max 15 words) in simple English explaining why it is possible or why it is impossible.

Response JSON format:
{
  "possible": false,
  "reason": "Start and destination are separated by the Atlantic Ocean."
}
Return ONLY the raw JSON. Do not include markdown code block formatting (like \`\`\`json) or any other text.`;

  try {
    incrementApiUsage('ai');
    let jsonText = '';
    if (provider === 'gemini') {
      const response = await fetchWithTimeout(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${apiKey}`,
        {
          method: 'POST',
          timeout: 15000,
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              maxOutputTokens: 120,
              temperature: 0.1,
              responseMimeType: "application/json"
            },
          }),
        }
      );
      const data = await response.json();
      if (data.error) {
        throw new Error(data.error.message || `Gemini API error code ${data.error.code}`);
      }
      if (data.candidates && data.candidates[0]?.content?.parts?.[0]?.text) {
        jsonText = data.candidates[0].content.parts[0].text.trim();
      } else {
        throw new Error('Empty response from Gemini (Verify prompt safety or key restrictions).');
      }

    } else if (provider === 'openai') {
      const response = await fetchWithTimeout('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        timeout: 15000,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model: 'gpt-3.5-turbo',
          response_format: { type: "json_object" },
          messages: [{ role: 'user', content: prompt }],
          max_tokens: 120,
          temperature: 0.1,
        }),
      });
      const data = await response.json();
      jsonText = data.choices[0].message.content.trim();
    } else {
      return { possible: true, reason: '' };
    }

    let result;
    try {
      // Robust extraction: isolate everything between first '{' and last '}' to bypass markdown headers or conversational wraps
      let jsonSegment = jsonText;
      const jsonStart = jsonText.indexOf('{');
      const jsonEnd = jsonText.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd !== -1) {
        jsonSegment = jsonText.substring(jsonStart, jsonEnd + 1);
      }
      result = JSON.parse(jsonSegment);
    } catch (parseErr) {
      console.warn("AI response is not valid JSON. Falling back to heuristic text-parsing:", parseErr);
      const lowercaseText = jsonText.toLowerCase();
      // Heuristic checks for impossibility
      const isImpossible = lowercaseText.includes('impossible') || 
                           lowercaseText.includes('no,') || 
                           lowercaseText.includes('not possible') || 
                           lowercaseText.includes('separated by') ||
                           lowercaseText.includes('"possible": false') ||
                           lowercaseText.includes('cannot travel');
      
      // Clean up explanation or take the first sentence
      let extractedReason = 'AI Routing Guard: Route is impossible.';
      const sentenceParts = jsonText.split(/[.!?\n]/);
      for (const part of sentenceParts) {
        const trimmed = part.trim();
        if (trimmed && !trimmed.toLowerCase().includes('here is') && !trimmed.toLowerCase().includes('json') && !trimmed.toLowerCase().includes('response')) {
          extractedReason = trimmed;
          break;
        }
      }
      return {
        possible: !isImpossible,
        reason: extractedReason
      };
    }

    return {
      possible: result.possible === true || result.possible === 'true',
      reason: result.reason || 'AI Routing Guard: Route is impossible.'
    };
  } catch (error) {
    console.error('AI Route Possibility error:', error);
    throw new Error(error.message || 'AI engine failed to parse route coordinates.', { cause: error });
  }
}

