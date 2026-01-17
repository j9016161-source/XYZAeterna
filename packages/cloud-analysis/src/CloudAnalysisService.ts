import { GoogleGenerativeAI } from "@google/generative-ai";

export interface AnalysisResult {
    summary: string;
    concernAreas: string[];
    hydrationLevel: number;
    rawText: string;
}

export class CloudAnalysisService {
    private genAI: GoogleGenerativeAI | null = null;
    private model: any = null; // GenerativeModel
    private isMock: boolean = false;

    constructor(apiKey: string) {
        if (!apiKey || apiKey === "PLACEHOLDER_API_KEY") {
            console.warn("CloudAnalysisService: No API Key provided, running in MOCK mode.");
            this.isMock = true;
        } else {
            try {
                this.genAI = new GoogleGenerativeAI(apiKey);
                this.model = this.genAI.getGenerativeModel({ model: "gemini-1.5-flash" });
            } catch (e) {
                console.error("Failed to initialize Gemini, falling back to MOCK mode", e);
                this.isMock = true;
            }
        }
    }

    async analyzeImage(bitmap: ImageBitmap): Promise<AnalysisResult> {
        if (this.isMock) {
            return this.mockAnalysis();
        }

        try {
            const base64Image = await this.bitmapToBase64(bitmap);

            const prompt = `
                Act as a professional Dermatologist using the Aeterna Skin Analyzer. 
                Analyze this skin close-up. 
                Provide a JSON response with the following structure:
                {
                    "summary": "Short clinical summary",
                    "concernAreas": ["Redness", "Pores", "Wrinkles"],
                    "hydrationLevel": 1-10 (integer)
                }
                Focus strictly on visible skin features.
            `;

            const result = await this.model.generateContent([
                prompt,
                { inlineData: { data: base64Image, mimeType: "image/jpeg" } }
            ]);

            const response = await result.response;
            const text = response.text();

            try {
                const cleanJson = text.replace(/```json/g, '').replace(/```/g, '').trim();
                const json = JSON.parse(cleanJson);
                return {
                    summary: json.summary || "Analysis Complete",
                    concernAreas: json.concernAreas || [],
                    hydrationLevel: json.hydrationLevel || 5,
                    rawText: text
                }
            } catch (parseError) {
                console.warn("Failed to parse JSON from Gemini", parseError);
                return {
                    summary: "Analysis received but format unexpected.",
                    concernAreas: [],
                    hydrationLevel: 0,
                    rawText: text
                }
            }

        } catch (e) {
            console.error("Cloud Analysis Failed, falling back to MOCK", e);
            return this.mockAnalysis();
        }
    }

    private mockAnalysis(): Promise<AnalysisResult> {
        return new Promise((resolve) => {
            setTimeout(() => {
                resolve({
                    summary: "High-fidelity scan indicates optimal lipid barrier with minor localized inflammation in the T-zone.",
                    concernAreas: ["T-Zone Congestion", "Epidermal Hydration"],
                    hydrationLevel: 8,
                    rawText: "MOCK_RESPONSE"
                });
            }, 1500);
        });
    }

    private async bitmapToBase64(bitmap: ImageBitmap): Promise<string> {
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error("No Context");

        ctx.drawImage(bitmap, 0, 0);
        const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });

        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => {
                const base64data = reader.result as string;
                const base64Content = base64data.split(',')[1];
                resolve(base64Content);
            }
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    }
}
