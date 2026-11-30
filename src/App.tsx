import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from '@/src/components/Layout';
import { NextWordPage } from '@/src/pages/NextWordPage';
import { CsvClassifierPage } from '@/src/pages/CsvClassifierPage';
import { MediaAnalyzerPage } from '@/src/pages/MediaAnalyzerPage';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout />}>
          <Route path="/" element={<NextWordPage />} />
          <Route path="/csv-classifier" element={<CsvClassifierPage />} />
          <Route path="/media" element={<MediaAnalyzerPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
