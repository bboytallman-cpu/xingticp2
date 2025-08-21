/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import { GoogleGenAI, Type } from '@google/genai';
import { useState, useMemo } from 'react';
import ReactDOM from 'react-dom/client';

// Define the expected JSON structure for the AI's response based on the provided table
const analysisSchema = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      assessmentArea: {
        type: Type.STRING,
        description: "评估部位 (e.g., '头部与颈椎', '肩部与上背').",
      },
      detectionItem: {
        type: Type.STRING,
        description: "检测项 (e.g., '探颈', '高低肩').",
      },
      assessmentLevel: {
        type: Type.STRING,
        description: "评估等级. Must be one of: '无异常', '轻度', '中度', '重度'.",
      },
      recommendation: {
        type: Type.STRING,
        description: "改善建议. A brief, actionable recommendation if an issue is detected. If '无异常', state '保持良好体态'.",
      },
    },
    required: ["assessmentArea", "detectionItem", "assessmentLevel", "recommendation"],
  },
};


// Helper function to convert a File object to a Gemini-compatible format
async function fileToGenerativePart(file: File) {
  const base64EncodedDataPromise = new Promise<string>((resolve) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve((reader.result as string).split(',')[1]);
    reader.readAsDataURL(file);
  });
  return {
    inlineData: { data: await base64EncodedDataPromise, mimeType: file.type },
  };
}

function App() {
  const [images, setImages] = useState<{
    front: { file: File, preview: string } | null,
    side: { file: File, preview: string } | null,
    back: { file: File, preview: string } | null,
  }>({
    front: null,
    side: null,
    back: null,
  });
  const [analysisResult, setAnalysisResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const ai = useMemo(() => new GoogleGenAI({ apiKey: process.env.API_KEY }), []);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>, view: 'front' | 'side' | 'back') => {
    const file = e.target.files[0];
    if (file) {
      setImages(prev => ({ ...prev, [view]: { file, preview: URL.createObjectURL(file) } }));
      // Clear previous results when a new image is uploaded
      setAnalysisResult(null);
      setError(null);
    }
  };

  const handleAnalyze = async () => {
    if (!images.front || !images.side || !images.back) {
      setError("Please upload all three images.");
      return;
    }

    setLoading(true);
    setAnalysisResult(null);
    setError(null);

    try {
      const imageParts = await Promise.all([
        fileToGenerativePart(images.front.file),
        fileToGenerativePart(images.side.file),
        fileToGenerativePart(images.back.file),
      ]);

      const prompt = `You are an expert kinesiologist and posture analyst. Analyze the provided three images: a front view, a side view, and a back view of a person's posture. 

Your task is to complete the following static posture assessment based on the images. For each detection item, determine the severity and provide a recommendation. Adhere strictly to the requested JSON format and schema.

**静态体态评估 (Static Posture Assessment)**

**1. 评估部位: 头部与颈椎 (Head & Neck)**
   - 检测项: 探颈 (Forward Head Posture) - 观察视角: 侧面站立
   - 检测项: 头部侧倾/旋转 (Head Tilt/Rotation) - 观察视角: 正面站立
   - 检测项: 颈椎反弓 (Reversed Cervical Curve) - 观察视角: 侧面站立

**2. 评估部位: 肩部与上背 (Shoulders & Upper Back)**
   - 检测项: 高低肩 (Uneven Shoulders) - 观察视角: 正面、背面站立
   - 检测项: 圆肩 (Rounded Shoulders) - 观察视角: 侧面站立
   - 检测项: 驼背 (Kyphosis/Hunchback) - 观察视角: 侧面站立
   - 检测项: 翼状/游离肩胛 (Winging/Floating Scapula) - 观察视角: 背面

**3. 评估部位: 腰腹与骨盆 (Core & Pelvis)**
   - 检测项: 胸椎/腰椎侧弯 (Thoracic/Lumbar Scoliosis) - 观察视角: 从正面看背部
   - 检测项: 骨盆前倾 (Anterior Pelvic Tilt) - 观察视角: 侧面站立
   - 检测项: 骨盆后倾 (Posterior Pelvic Tilt) - 观察视角: 侧面站立
   - 检测项: 骨盆侧倾 (Lateral Pelvic Tilt) - 观察视角: 正面站立

**4. 评估部位: 上肢 (Upper Limbs)**
   - 检测项: 肘关节超伸 (Elbow Hyperextension) - 观察视角: 正面
   - 检测项: 长短臂 (Arm Length Discrepancy) - 观察视角: 正面、背面站立

**5. 评估部位: 下肢与足部 (Lower Limbs & Feet)**
   - 检测项: X型腿 (Knock-Knees / Genu Valgum) - 观察视角: 正面站立
   - 检测项: O型腿 (Bowlegs / Genu Varum) - 观察视角: 正面站立
   - 检测项: 膝超伸 (Knee Hyperextension) - 观察视角: 侧面站立
   - 检测项: 内/外八字脚 (Pigeon Toes / Duck Feet) - 观察视角: 正面自然行走
   - 检测项: 足内翻/足外翻 (Foot Inversion/Eversion) - 观察视角: 侧面站立

For each item, provide the 'assessmentArea', 'detectionItem', 'assessmentLevel' ('无异常', '轻度', '中度', '重度'), and a 'recommendation'. If there is no abnormality, the recommendation should be '保持良好体态'.`;
      
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: {
            parts: [
                { text: prompt },
                ...imageParts,
            ],
        },
        config: {
          responseMimeType: "application/json",
          responseSchema: analysisSchema,
        }
      });
      
      const resultText = response.text;
      const parsedResult = JSON.parse(resultText);
      setAnalysisResult(parsedResult);

    } catch (err) {
      console.error(err);
      setError("An error occurred during analysis. Please try again.");
    } finally {
      setLoading(false);
    }
  };
  
  const allImagesUploaded = images.front && images.side && images.back;

  return (
    <main className="container">
      <header>
        <h1>AI Posture Analyzer</h1>
        <p>Upload front, side, and back views for a complete analysis.</p>
      </header>

      <section className="upload-section">
        {(['front', 'side', 'back'] as const).map((view) => (
          <div key={view} className="upload-box">
            <label htmlFor={`${view}-upload`}>
              {images[view] ? (
                <img src={images[view].preview} alt={`${view} view preview`} className="image-preview" />
              ) : (
                <div className="upload-placeholder">
                  <span>+</span>
                  <p>{view.charAt(0).toUpperCase() + view.slice(1)} View</p>
                  <p className="chinese-label">
                    {view === 'front' ? '正面图' : view === 'side' ? '侧视图' : '背视图'}
                  </p>
                </div>
              )}
            </label>
            <input
              id={`${view}-upload`}
              type="file"
              accept="image/*"
              onChange={(e) => handleImageChange(e, view)}
              style={{ display: 'none' }}
            />
          </div>
        ))}
      </section>

      <button onClick={handleAnalyze} disabled={!allImagesUploaded || loading}>
        {loading ? 'Analyzing...' : 'Analyze Posture (开始分析)'}
      </button>

      {error && <p className="error">{error}</p>}
      
      {loading && <div className="loader"></div>}

      {analysisResult && (
        <section className="results-section">
          <h2>Analysis Results</h2>
          <table>
            <thead>
              <tr>
                <th>评估部位 (Area)</th>
                <th>检测项 (Item)</th>
                <th>评估等级 (Level)</th>
                <th>改善建议 (Recommendation)</th>
              </tr>
            </thead>
            <tbody>
              {analysisResult.map((item, index) => (
                <tr key={index}>
                  <td>{item.assessmentArea}</td>
                  <td>{item.detectionItem}</td>
                  <td>{item.assessmentLevel}</td>
                  <td>{item.recommendation}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </main>
  );
}

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(<App />);