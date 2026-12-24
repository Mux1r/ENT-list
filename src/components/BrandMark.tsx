/** 去背的簡化標誌，給 app 裡的小圖示用；彩色圖示縮小後像貼上去的，深色模式還會露出一塊淺色底。 */
export default function BrandMark({ mascot, className }: { mascot: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      {mascot ? (
        <>
          <path d="M3 14c0-5 3.2-8 7.4-8s7.4 3 7.4 8c0 4.2-3.2 6.6-7.4 6.6S3 18.2 3 14Z"/>
          <path d="M3.3 12.4c3-.5 4.9-2 5.7-4 1.5 2.2 4.4 3.6 8.6 4"/>
          <path d="M8 14.6v1.8M12.9 14.6v1.8"/>
          <path d="m15.2 6.3 1.2-3.5 2 1.9 2.8-.5L20 7.6Z" fill="currentColor" fillOpacity=".35"/>
          <path d="M19.2 7.6c2.2 3 2.2 6.2.6 9.4"/>
        </>
      ) : (
        <>
          <rect x="4.2" y="4" width="15.6" height="17.6" rx="2.6"/>
          <rect x="8.6" y="2.2" width="6.8" height="3.6" rx="1.2" fill="currentColor" fillOpacity=".35"/>
          <path d="M7.2 13.6h2.3l1.5-3.2 2.2 5.8 1.5-2.6h2.1"/>
        </>
      )}
    </svg>
  );
}
