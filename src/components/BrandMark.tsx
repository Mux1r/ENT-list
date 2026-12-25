/** app 裡的小標誌。原始版是彩色圖（.brand-mark），醫療姬版是單色線條；彩色的主畫面圖示縮小後會像貼上去的，不用在這裡。 */
export default function BrandMark({ mascot, className }: { mascot: boolean; className?: string }) {
  if (!mascot) return <span aria-hidden="true" className={`mark brand-mark ${className ?? ''}`} />;
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`mark ${className ?? ''}`}>
      <path d="M3 14c0-5 3.2-8 7.4-8s7.4 3 7.4 8c0 4.2-3.2 6.6-7.4 6.6S3 18.2 3 14Z"/>
      <path d="M3.3 12.4c3-.5 4.9-2 5.7-4 1.5 2.2 4.4 3.6 8.6 4"/>
      <path d="M8 14.6v1.8M12.9 14.6v1.8"/>
      <path d="m15.2 6.3 1.2-3.5 2 1.9 2.8-.5L20 7.6Z" fill="currentColor" fillOpacity=".35"/>
      <path d="M19.2 7.6c2.2 3 2.2 6.2.6 9.4"/>
    </svg>
  );
}
