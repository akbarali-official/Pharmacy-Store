// VIP Pharmacy BACKEND - Prescription register + one-command database update tool (adds one table)
// Usage (inside the Pharmacy-Store folder):  node rx-backend.js
// This script only updates files. Any file it overwrites is first copied to the "_update_backup" folder.
const fs = require('fs');
const path = require('path');

const NAME = 'vip-pharmacy-backend';
let ROOT = null;
const here = process.cwd();
try { if (JSON.parse(fs.readFileSync(path.join(here, 'package.json'), 'utf8')).name === NAME) ROOT = here; } catch (e) {}
if (!ROOT && fs.existsSync(path.join(here, NAME, 'package.json'))) ROOT = path.join(here, NAME);
if (!ROOT) { console.log('ERROR: folder "' + NAME + '" was not found. Run this script from the folder that contains ' + NAME + ' (Pharmacy-Store).'); process.exit(1); }

const FILES = {"src/routes/rx.ts": "aW1wb3J0IHsgUm91dGVyIH0gZnJvbSAnZXhwcmVzcyc7CmltcG9ydCB7IHogfSBmcm9tICd6b2QnOwppbXBvcnQgeyBwcmlzbWEgfSBmcm9tICcuLi9kYic7CmltcG9ydCB7IGF1dGgsIHdyYXAsIGF1ZGl0LCBIdHRwRXJyb3IsIHBhZ2VPZiB9IGZyb20gJy4uL21pZGRsZXdhcmUnOwoKZXhwb3J0IGNvbnN0IHIgPSBSb3V0ZXIoKTsKY29uc3Qgc2MgPSBwcmlzbWEgYXMgYW55Owpjb25zdCBXUklURSA9IFsnT1dORVInLCAnTUFOQUdFUicsICdQSEFSTUFDSVNUJ107CmNvbnN0IFZJRVcgPSBbLi4uV1JJVEUsICdBQ0NPVU5UQU5UJ107CmNvbnN0IGNzdkNlbGwgPSAodjogYW55KSA9PiB7IGxldCBzID0gdiA9PSBudWxsID8gJycgOiBTdHJpbmcodik7IGlmICgvXls9K1wtQFx0XHJdLy50ZXN0KHMpKSBzID0gIiciICsgczsgcmV0dXJuIC9bIixcbl0vLnRlc3QocykgPyAnIicgKyBzLnJlcGxhY2UoLyIvZywgJyIiJykgKyAnIicgOiBzOyB9OwoKY29uc3QgZW50cnkgPSB6Lm9iamVjdCh7CiAgaW52b2ljZU5vOiB6LnN0cmluZygpLnRyaW0oKS5tYXgoMzApLm9wdGlvbmFsKCkub3Ioei5saXRlcmFsKCcnKSksCiAgcGF0aWVudE5hbWU6IHouc3RyaW5nKCkudHJpbSgpLm1pbigyKS5tYXgoMTAwKSwKICBwYXRpZW50QWdlOiB6LnN0cmluZygpLnRyaW0oKS5tYXgoMjApLm9wdGlvbmFsKCkub3Ioei5saXRlcmFsKCcnKSksCiAgcGF0aWVudFBob25lOiB6LnN0cmluZygpLnRyaW0oKS5tYXgoMzApLm9wdGlvbmFsKCkub3Ioei5saXRlcmFsKCcnKSksCiAgcHJlc2NyaWJlck5hbWU6IHouc3RyaW5nKCkudHJpbSgpLm1pbigyKS5tYXgoMTAwKSwKICBwcmVzY3JpYmVyUmVnTm86IHouc3RyaW5nKCkudHJpbSgpLm1heCg2MCkub3B0aW9uYWwoKS5vcih6LmxpdGVyYWwoJycpKSwKICBwcmVzY3JpYmVyQ2xpbmljOiB6LnN0cmluZygpLnRyaW0oKS5tYXgoMTUwKS5vcHRpb25hbCgpLm9yKHoubGl0ZXJhbCgnJykpLAogIHByZXNjcmlwdGlvbkRhdGU6IHouc3RyaW5nKCkucmVnZXgoL15cZHs0fS1cZHsyfS1cZHsyfSQvLCAncHJlc2NyaXB0aW9uIGRhdGUgbXVzdCBiZSBZWVlZLU1NLUREJyksCiAgaXRlbXM6IHouYXJyYXkoei5vYmplY3QoeyBuYW1lOiB6LnN0cmluZygpLnRyaW0oKS5taW4oMSkubWF4KDE1MCksIHF0eTogei5udW1iZXIoKS5pbnQoKS5wb3NpdGl2ZSgpLm1heCgxMDAwMDApIH0pKS5taW4oMSkubWF4KDUwKSwKICBub3Rlczogei5zdHJpbmcoKS50cmltKCkubWF4KDMwMCkub3B0aW9uYWwoKS5vcih6LmxpdGVyYWwoJycpKSwKfSk7CmNvbnN0IGNsZWFuID0gKHM/OiBzdHJpbmcpID0+IChzICYmIHMudHJpbSgpID8gcy50cmltKCkgOiBudWxsKTsKCnIuZ2V0KCcvcngnLCBhdXRoKC4uLlZJRVcpLCB3cmFwKGFzeW5jIChyZXE6IGFueSwgcmVzOiBhbnkpID0+IHsKICBjb25zdCB7IHEsIGZyb20sIHRvLCB2b2lkZWQgfSA9IHJlcS5xdWVyeTsKICBjb25zdCB7IHBhZ2UsIHBhZ2VTaXplLCBza2lwLCB0YWtlIH0gPSBwYWdlT2YocmVxLnF1ZXJ5KTsKICBjb25zdCB3aGVyZTogYW55ID0geyBicmFuY2hJZDogcmVxLnVzZXIuYnJhbmNoSWQgfTsKICBpZiAodm9pZGVkICE9PSAnMScpIHdoZXJlLnZvaWRlZEF0ID0gbnVsbDsKICBpZiAocSkgeyBjb25zdCBzID0gU3RyaW5nKHEpOyB3aGVyZS5PUiA9IFsncGF0aWVudE5hbWUnLCAncHJlc2NyaWJlck5hbWUnLCAnaW52b2ljZU5vJywgJ3ByZXNjcmliZXJSZWdObycsICdwYXRpZW50UGhvbmUnXS5tYXAoKGYpID0+ICh7IFtmXTogeyBjb250YWluczogcywgbW9kZTogJ2luc2Vuc2l0aXZlJyB9IH0pKTsgfQogIGlmIChmcm9tIHx8IHRvKSB3aGVyZS5wcmVzY3JpcHRpb25EYXRlID0geyAuLi4oZnJvbSA/IHsgZ3RlOiBuZXcgRGF0ZShmcm9tICsgJ1QwMDowMDowMCcpIH0gOiB7fSksIC4uLih0byA/IHsgbHRlOiBuZXcgRGF0ZSh0byArICdUMDA6MDA6MDAnKSB9IDoge30pIH07CiAgY29uc3QgW3RvdGFsLCBpdGVtc10gPSBhd2FpdCBQcm9taXNlLmFsbChbc2MucHJlc2NyaXB0aW9uTG9nLmNvdW50KHsgd2hlcmUgfSksIHNjLnByZXNjcmlwdGlvbkxvZy5maW5kTWFueSh7IHdoZXJlLCBvcmRlckJ5OiB7IGlkOiAnZGVzYycgfSwgc2tpcCwgdGFrZSB9KV0pOwogIGNvbnN0IHVzZXJzID0gYXdhaXQgcHJpc21hLnVzZXIuZmluZE1hbnkoeyB3aGVyZTogeyBpZDogeyBpbjogWy4uLm5ldyBTZXQoaXRlbXMubWFwKCh4OiBhbnkpID0+IHgudXNlcklkKSldIGFzIG51bWJlcltdIH0gfSwgc2VsZWN0OiB7IGlkOiB0cnVlLCBuYW1lOiB0cnVlIH0gfSk7CiAgY29uc3Qgbm0gPSBuZXcgTWFwKHVzZXJzLm1hcCgodSkgPT4gW3UuaWQsIHUubmFtZV0pKTsKICByZXMuanNvbih7IHRvdGFsLCBwYWdlLCBwYWdlU2l6ZSwgaXRlbXM6IGl0ZW1zLm1hcCgoeDogYW55KSA9PiAoeyAuLi54LCByZWNvcmRlZEJ5OiBubS5nZXQoeC51c2VySWQpIHx8ICcnIH0pKSB9KTsKfSkpOwoKci5wb3N0KCcvcngnLCBhdXRoKC4uLldSSVRFKSwgd3JhcChhc3luYyAocmVxOiBhbnksIHJlczogYW55KSA9PiB7CiAgY29uc3QgYiA9IGVudHJ5LnBhcnNlKHJlcS5ib2R5KTsKICBjb25zdCByb3cgPSBhd2FpdCBzYy5wcmVzY3JpcHRpb25Mb2cuY3JlYXRlKHsKICAgIGRhdGE6IHsKICAgICAgYnJhbmNoSWQ6IHJlcS51c2VyLmJyYW5jaElkLCB1c2VySWQ6IHJlcS51c2VyLmlkLCBpbnZvaWNlTm86IGNsZWFuKGIuaW52b2ljZU5vKSwgcGF0aWVudE5hbWU6IGIucGF0aWVudE5hbWUsIHBhdGllbnRBZ2U6IGNsZWFuKGIucGF0aWVudEFnZSksIHBhdGllbnRQaG9uZTogY2xlYW4oYi5wYXRpZW50UGhvbmUpLAogICAgICBwcmVzY3JpYmVyTmFtZTogYi5wcmVzY3JpYmVyTmFtZSwgcHJlc2NyaWJlclJlZ05vOiBjbGVhbihiLnByZXNjcmliZXJSZWdObyksIHByZXNjcmliZXJDbGluaWM6IGNsZWFuKGIucHJlc2NyaWJlckNsaW5pYyksIHByZXNjcmlwdGlvbkRhdGU6IG5ldyBEYXRlKGIucHJlc2NyaXB0aW9uRGF0ZSksCiAgICAgIGl0ZW1zOiBiLml0ZW1zLCBub3RlczogY2xlYW4oYi5ub3RlcyksCiAgICB9LAogIH0pOwogIGF3YWl0IGF1ZGl0KHJlcSwgJ0NSRUFURScsICdQcmVzY3JpcHRpb25Mb2cnLCByb3cuaWQsIHsgaW52b2ljZU5vOiBiLmludm9pY2VObyB8fCBudWxsIH0pOwogIHJlcy5qc29uKHJvdyk7Cn0pKTsKCi8vIEVudHJpZXMgYXJlIG5ldmVyIGRlbGV0ZWQgKGF1ZGl0IHRyYWlsKS4gQSBtYW5hZ2VyIGNhbiB2b2lkIG9uZSB3aXRoIGEgcmVhc29uLgpyLnBvc3QoJy9yeC86aWQvdm9pZCcsIGF1dGgoJ09XTkVSJywgJ01BTkFHRVInKSwgd3JhcChhc3luYyAocmVxOiBhbnksIHJlczogYW55KSA9PiB7CiAgY29uc3QgaWQgPSBOdW1iZXIocmVxLnBhcmFtcy5pZCk7CiAgY29uc3QgYiA9IHoub2JqZWN0KHsgcmVhc29uOiB6LnN0cmluZygpLnRyaW0oKS5taW4oMykubWF4KDIwMCkgfSkucGFyc2UocmVxLmJvZHkpOwogIGNvbnN0IHggPSBhd2FpdCBzYy5wcmVzY3JpcHRpb25Mb2cudXBkYXRlTWFueSh7IHdoZXJlOiB7IGlkLCBicmFuY2hJZDogcmVxLnVzZXIuYnJhbmNoSWQsIHZvaWRlZEF0OiBudWxsIH0sIGRhdGE6IHsgdm9pZGVkQXQ6IG5ldyBEYXRlKCksIHZvaWRSZWFzb246IGIucmVhc29uLCB2b2lkZWRCeUlkOiByZXEudXNlci5pZCB9IH0pOwogIGlmICgheC5jb3VudCkgdGhyb3cgbmV3IEh0dHBFcnJvcig0MDQsICdFbnRyeSBub3QgZm91bmQgb3IgYWxyZWFkeSB2b2lkZWQnKTsKICBhd2FpdCBhdWRpdChyZXEsICdWT0lEJywgJ1ByZXNjcmlwdGlvbkxvZycsIGlkLCB7IHJlYXNvbjogYi5yZWFzb24gfSk7CiAgcmVzLmpzb24oeyBvazogdHJ1ZSB9KTsKfSkpOwoKci5nZXQoJy9yeC5jc3YnLCBhdXRoKC4uLlZJRVcpLCB3cmFwKGFzeW5jIChyZXE6IGFueSwgcmVzOiBhbnkpID0+IHsKICBjb25zdCB7IGZyb20sIHRvIH0gPSByZXEucXVlcnk7CiAgY29uc3Qgd2hlcmU6IGFueSA9IHsgYnJhbmNoSWQ6IHJlcS51c2VyLmJyYW5jaElkLCB2b2lkZWRBdDogbnVsbCB9OwogIGlmIChmcm9tIHx8IHRvKSB3aGVyZS5wcmVzY3JpcHRpb25EYXRlID0geyAuLi4oZnJvbSA/IHsgZ3RlOiBuZXcgRGF0ZShmcm9tICsgJ1QwMDowMDowMCcpIH0gOiB7fSksIC4uLih0byA/IHsgbHRlOiBuZXcgRGF0ZSh0byArICdUMDA6MDA6MDAnKSB9IDoge30pIH07CiAgY29uc3Qgcm93cyA9IGF3YWl0IHNjLnByZXNjcmlwdGlvbkxvZy5maW5kTWFueSh7IHdoZXJlLCBvcmRlckJ5OiB7IGlkOiAnYXNjJyB9IH0pOwogIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtVHlwZScsICd0ZXh0L2NzdjsgY2hhcnNldD11dGYtOCcpOwogIHJlcy5zZXRIZWFkZXIoJ0NvbnRlbnQtRGlzcG9zaXRpb24nLCAnYXR0YWNobWVudDsgZmlsZW5hbWU9InByZXNjcmlwdGlvbi1yZWdpc3Rlci5jc3YiJyk7CiAgcmVzLnNlbmQoJ1x1RkVGRicgKyBbJ0VudHJ5LFJlY29yZGVkLFByZXNjcmlwdGlvbiBkYXRlLEludm9pY2UsUGF0aWVudCxBZ2UsUGhvbmUsUHJlc2NyaWJlcixSZWcgbm8sQ2xpbmljLE1lZGljaW5lcyxOb3RlcycsCiAgICAuLi5yb3dzLm1hcCgoeDogYW55KSA9PiBbeC5pZCwgeC5jcmVhdGVkQXQudG9JU09TdHJpbmcoKS5zbGljZSgwLCAxMCksIHgucHJlc2NyaXB0aW9uRGF0ZS50b0lTT1N0cmluZygpLnNsaWNlKDAsIDEwKSwgeC5pbnZvaWNlTm8sIHgucGF0aWVudE5hbWUsIHgucGF0aWVudEFnZSwgeC5wYXRpZW50UGhvbmUsIHgucHJlc2NyaWJlck5hbWUsIHgucHJlc2NyaWJlclJlZ05vLCB4LnByZXNjcmliZXJDbGluaWMsCiAgICAgICh4Lml0ZW1zIGFzIGFueVtdKS5tYXAoKGkpID0+IGAke2kubmFtZX0geCR7aS5xdHl9YCkuam9pbignOyAnKSwgeC5ub3Rlc10ubWFwKGNzdkNlbGwpLmpvaW4oJywnKSldLmpvaW4oJ1xuJykpOwp9KSk7Cg==", "scripts/neon-migrate.js": "Ly8gT25lLWNvbW1hbmQgZGF0YWJhc2UgdXBkYXRlIGZvciBBTlkgUG9zdGdyZVNRTCAoTmVvbiBsaXZlIGRhdGFiYXNlIG9yIHlvdXIgbGFwdG9wKS4KLy8gSXQgY29tcGFyZXMgdGhlIGRhdGFiYXNlIHdpdGggcHJpc21hL3NjaGVtYS5wcmlzbWEsIHdyaXRlcyB0aGUgbWlzc2luZyBjaGFuZ2VzIGFzIGEgbWlncmF0aW9uIGZvbGRlciwgY2hlY2tzIG5vdGhpbmcgaXMgZHJvcHBlZCwgYW5kIGFwcGxpZXMgaXQuCi8vCi8vIFVzYWdlIChXaW5kb3dzIENvbW1hbmQgUHJvbXB0LCBpbnNpZGUgdGhlIHZpcC1waGFybWFjeS1iYWNrZW5kIGZvbGRlcik6Ci8vICAgbm9kZSBzY3JpcHRzL25lb24tbWlncmF0ZS5qcyAicG9zdGdyZXNxbDovL1VTRVI6UEFTU1dPUkRASE9TVC9EQj9zc2xtb2RlPXJlcXVpcmUiIG15X2NoYW5nZV9uYW1lCi8vIEZvciBOZW9uIHVzZSB0aGUgRElSRUNUIGNvbm5lY3Rpb24gc3RyaW5nIChwb29saW5nIE9GRiksIGJyYW5jaCAicHJvZHVjdGlvbiIuCmNvbnN0IHsgc3Bhd25TeW5jIH0gPSByZXF1aXJlKCdjaGlsZF9wcm9jZXNzJyk7CmNvbnN0IGZzID0gcmVxdWlyZSgnZnMnKTsKY29uc3QgcGF0aCA9IHJlcXVpcmUoJ3BhdGgnKTsKCmxldCB1cmwgPSBwcm9jZXNzLmFyZ3ZbMl07CmNvbnN0IG5hbWUgPSAocHJvY2Vzcy5hcmd2WzNdIHx8ICd1cGRhdGUnKS5yZXBsYWNlKC9bXmEtekEtWjAtOV9dL2csICdfJyk7CmlmICghdXJsIHx8ICEvXnBvc3RncmVzKHFsKT86XC9cLy8udGVzdCh1cmwpKSB7CiAgY29uc29sZS5sb2coJ1VzYWdlOiBub2RlIHNjcmlwdHMvbmVvbi1taWdyYXRlLmpzICI8cG9zdGdyZXNxbCBjb25uZWN0aW9uIHN0cmluZz4iIDxuYW1lPicpOwogIHByb2Nlc3MuZXhpdCgxKTsKfQp1cmwgPSB1cmwucmVwbGFjZSgvWyY/XWNoYW5uZWxfYmluZGluZz1yZXF1aXJlLywgKG0pID0+IChtLnN0YXJ0c1dpdGgoJz8nKSA/ICc/JyA6ICcnKSkucmVwbGFjZSgvXD8kLywgJycpOwpjb25zdCBob3N0ID0gKHVybC5tYXRjaCgvQChbXi86P10rKS8pIHx8IFtdKVsxXSB8fCAnPyc7CmNvbnNvbGUubG9nKCdEYXRhYmFzZSBob3N0OiAnICsgaG9zdCArICgvbmVvblwudGVjaC8udGVzdChob3N0KSA/ICcgIChOZW9uKScgOiAvbG9jYWxob3N0fDEyN1wuMFwuMFwuMS8udGVzdChob3N0KSA/ICcgICh0aGlzIGNvbXB1dGVyKScgOiAnJykpOwoKY29uc3QgZW52ID0geyAuLi5wcm9jZXNzLmVudiwgREFUQUJBU0VfVVJMOiB1cmwgfTsKY29uc3QgcnVuID0gKGFyZ3MsIG9wdHMgPSB7fSkgPT4gc3Bhd25TeW5jKCducHgnLCBhcmdzLCB7IGVudiwgc2hlbGw6IHRydWUsIGVuY29kaW5nOiAndXRmOCcsIG1heEJ1ZmZlcjogNjQgKiAxMDI0ICogMTAyNCwgLi4ub3B0cyB9KTsKCmNvbnNvbGUubG9nKCcxLzMgQ29tcGFyaW5nIHRoZSBkYXRhYmFzZSB3aXRoIHRoZSBzY2hlbWEuLi4nKTsKY29uc3QgZGlmZiA9IHJ1bihbJ3ByaXNtYScsICdtaWdyYXRlJywgJ2RpZmYnLCAnLS1mcm9tLXVybCcsIEpTT04uc3RyaW5naWZ5KHVybCksICctLXRvLXNjaGVtYS1kYXRhbW9kZWwnLCAncHJpc21hL3NjaGVtYS5wcmlzbWEnLCAnLS1zY3JpcHQnXSk7CmlmIChkaWZmLnN0YXR1cyAhPT0gMCkgeyBjb25zb2xlLmxvZyhkaWZmLnN0ZGVyciB8fCBkaWZmLnN0ZG91dCk7IGNvbnNvbGUubG9nKCdDb3VsZCBub3QgY29tcGFyZS4gSXMgdGhlIGNvbm5lY3Rpb24gc3RyaW5nIGNvcnJlY3QgYW5kIHRoZSBkYXRhYmFzZSBydW5uaW5nPycpOyBwcm9jZXNzLmV4aXQoMSk7IH0KY29uc3Qgc3FsID0gKGRpZmYuc3Rkb3V0IHx8ICcnKS50cmltKCk7CmlmICghc3FsIHx8IC9eLS0gVGhpcyBpcyBhbiBlbXB0eSBtaWdyYXRpb25cLj8kL20udGVzdChzcWwpKSB7IGNvbnNvbGUubG9nKCdOb3RoaW5nIHRvIGNoYW5nZTogdGhlIGRhdGFiYXNlIGFscmVhZHkgbWF0Y2hlcyB0aGUgc2NoZW1hLicpOyB9CmVsc2UgewogIGlmICgvXGJEUk9QXGIvaS50ZXN0KHNxbCkpIHsKICAgIGNvbnNvbGUubG9nKCdTVE9QUEVEOiB0aGUgY2hhbmdlcyBjb250YWluIERST1AgKHRoZXkgd291bGQgZGVsZXRlIHNvbWV0aGluZykuIE5vdGhpbmcgd2FzIGFwcGxpZWQuJyk7CiAgICBjb25zb2xlLmxvZyhzcWwuc3BsaXQoJ1xuJykuZmlsdGVyKChsKSA9PiAvRFJPUC9pLnRlc3QobCkpLmpvaW4oJ1xuJykpOwogICAgY29uc29sZS5sb2coJ1NlbmQgdGhlc2UgbGluZXMgdG8geW91ciBkZXZlbG9wZXIgYmVmb3JlIGNvbnRpbnVpbmcuJyk7CiAgICBwcm9jZXNzLmV4aXQoMik7CiAgfQogIGNvbnN0IHN0YW1wID0gbmV3IERhdGUoKS50b0lTT1N0cmluZygpLnJlcGxhY2UoL1stOlRdL2csICcnKS5zbGljZSgwLCAxNCk7CiAgY29uc3QgZGlyID0gcGF0aC5qb2luKCdwcmlzbWEnLCAnbWlncmF0aW9ucycsIHN0YW1wICsgJ18nICsgbmFtZSk7CiAgZnMubWtkaXJTeW5jKGRpciwgeyByZWN1cnNpdmU6IHRydWUgfSk7CiAgZnMud3JpdGVGaWxlU3luYyhwYXRoLmpvaW4oZGlyLCAnbWlncmF0aW9uLnNxbCcpLCBzcWwgKyAnXG4nKTsKICBjb25zb2xlLmxvZygnMi8zIENyZWF0ZWQgJyArIGRpciArICcgd2l0aCAnICsgKHNxbC5tYXRjaCgvQ1JFQVRFIFRBQkxFL2cpIHx8IFtdKS5sZW5ndGggKyAnIG5ldyB0YWJsZShzKSBhbmQgJyArIChzcWwubWF0Y2goL0FERCBDT0xVTU4vZykgfHwgW10pLmxlbmd0aCArICcgbmV3IGNvbHVtbihzKS4gTm90aGluZyBpcyBkZWxldGVkLicpOwp9CmNvbnNvbGUubG9nKCczLzMgQXBwbHlpbmcgbWlncmF0aW9ucy4uLicpOwpjb25zdCBkZXAgPSBydW4oWydwcmlzbWEnLCAnbWlncmF0ZScsICdkZXBsb3knXSwgeyBzdGRpbzogJ2luaGVyaXQnLCBlbmNvZGluZzogdW5kZWZpbmVkIH0pOwppZiAoZGVwLnN0YXR1cyAhPT0gMCkgeyBjb25zb2xlLmxvZygnXG5UaGUgdXBkYXRlIGZhaWxlZC4gQ29weSB0aGUgZXJyb3IgdGV4dCBhYm92ZSAoaGlkZSB0aGUgcGFzc3dvcmQpIGFuZCBzZW5kIGl0IHRvIHlvdXIgZGV2ZWxvcGVyLicpOyBwcm9jZXNzLmV4aXQoZGVwLnN0YXR1cyB8fCAxKTsgfQpjb25zb2xlLmxvZygnXG5ET05FLiBSZW1lbWJlciB0byBjb21taXQgYW5kIHB1c2ggdGhlIG5ldyBmb2xkZXIgaW5zaWRlIHByaXNtYS9taWdyYXRpb25zLicpOwo=", "docs/PRESCRIPTIONS.md": "IyBQcmVzY3JpcHRpb24gcmVnaXN0ZXIKCktlZXAgYSBwZXJtYW5lbnQgcmVjb3JkIG9mIHByZXNjcmlwdGlvbiBtZWRpY2luZXMgeW91IGRpc3BlbnNlIChyZXF1aXJlZCBieSBwaGFybWFjeSByZWd1bGF0aW9ucyBpbiBtYW55IGNvdW50cmllcykuCgojIyBBZGQgYW4gZW50cnkKMS4gKlByZXNjcmlwdGlvbiBSZWdpc3Rlciog4oaSICoqKyBOZXcgZW50cnkqKi4KMi4gT3B0aW9uYWw6IHR5cGUgdGhlICoqaW52b2ljZSBudW1iZXIqKiBhbmQgcHJlc3MgKipMb2FkIGZyb20gaW52b2ljZSoqIHRvIGZpbGwgdGhlIG1lZGljaW5lcyBhdXRvbWF0aWNhbGx5LgozLiBFbnRlciB0aGUgcGF0aWVudCwgdGhlIHByZXNjcmliZXIgKG5hbWUsIHJlZ2lzdHJhdGlvbiBudW1iZXIsIGNsaW5pYykgYW5kIHRoZSBwcmVzY3JpcHRpb24gZGF0ZS4gU2F2ZS4KCiMjIFJ1bGVzCi0gRW50cmllcyBjYW5ub3QgYmUgZGVsZXRlZCBvciBlZGl0ZWQuIEEgbWFuYWdlciBjYW4gKip2b2lkKiogYW4gZW50cnkgd2l0aCBhIHJlYXNvbjsgdm9pZGVkIGVudHJpZXMgc3RheSBpbiB0aGUgaGlzdG9yeS4KLSBTZWFyY2ggYnkgcGF0aWVudCwgcHJlc2NyaWJlciwgcmVnaXN0cmF0aW9uIG51bWJlciwgcGhvbmUgb3IgaW52b2ljZS4gRXhwb3J0IHRvIENTViBmb3IgaW5zcGVjdGlvbnMuCi0gUGhhcm1hY2lzdHMsIG1hbmFnZXJzIGFuZCBvd25lcnMgY2FuIGFkZCBlbnRyaWVzOyBhY2NvdW50YW50cyBjYW4gdmlldyBhbmQgZXhwb3J0LgoKIyMgRGF0YWJhc2UgdXBkYXRlIGhlbHBlcgpgbm9kZSBzY3JpcHRzL25lb24tbWlncmF0ZS5qcyAiPGNvbm5lY3Rpb24gc3RyaW5nPiIgPG5hbWU+YCBjb21wYXJlcyB0aGUgZGF0YWJhc2Ugd2l0aCB0aGUgc2NoZW1hLCBjcmVhdGVzIHRoZSBtaWdyYXRpb24sIHJlZnVzZXMgdG8gcnVuIGlmIGFueXRoaW5nIHdvdWxkIGJlIGRlbGV0ZWQsIGFuZCBhcHBsaWVzIGl0LiBVc2UgdGhlICoqZGlyZWN0KiogTmVvbiBjb25uZWN0aW9uIHN0cmluZyAocG9vbGluZyBvZmYpIGZvciB0aGUgbGl2ZSBkYXRhYmFzZS4K"};
const stamp = new Date().toISOString().replace(/[:T]/g, '-').slice(0, 16);
const bak = path.join(ROOT, '_update_backup', stamp);
let written = 0, backedUp = 0;
for (const [rel, b64] of Object.entries(FILES)) {
  const full = path.join(ROOT, rel);
  const data = Buffer.from(b64, 'base64');
  if (fs.existsSync(full)) {
    if (fs.readFileSync(full).equals(data)) continue; // pehle se same
    const b = path.join(bak, rel);
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.copyFileSync(full, b);
    backedUp++;
  }
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, data);
  written++;
}

const APPENDS = [];
for (const a of APPENDS) {
  const full = path.join(ROOT, a.path);
  const cur = fs.existsSync(full) ? fs.readFileSync(full, 'utf8') : '';
  if (cur.includes(a.marker)) continue;
  fs.writeFileSync(full, cur + (cur.endsWith('\n') || !cur ? '' : '\n') + a.text);
  written++;
}


function patchFile(rel, steps) {
  const full = path.join(ROOT, rel);
  if (!fs.existsSync(full)) { console.log('WARNING: ' + rel + ' was not found - skipped.'); return; }
  const orig = fs.readFileSync(full, 'utf8');
  let t = orig;
  for (const s of steps) {
    if (s.skipIf && t.includes(s.skipIf)) continue;
    if (!s.re.test(t)) { console.log('WARNING: could not patch ' + rel + ' automatically (' + s.label + ').\n         Please add manually: ' + s.manual); continue; }
    t = s.sub !== undefined ? t.replace(s.re, s.sub) : t.replace(s.re, (line) => line + s.add);
  }
  if (t !== orig) {
    const b = path.join(bak, rel);
    fs.mkdirSync(path.dirname(b), { recursive: true });
    fs.writeFileSync(b, orig);
    fs.writeFileSync(full, t);
    backedUp++;
    written++;
    console.log('Patched ' + rel);
  }
}
const MODELS = "\n// ---- Prescription register ----\nmodel PrescriptionLog {\n  id               Int       @id @default(autoincrement())\n  branchId         Int\n  userId           Int\n  invoiceNo        String?\n  patientName      String\n  patientAge       String?\n  patientPhone     String?\n  prescriberName   String\n  prescriberRegNo  String?\n  prescriberClinic String?\n  prescriptionDate DateTime  @db.Date\n  items            Json\n  notes            String?\n  voidedAt         DateTime?\n  voidReason       String?\n  voidedById       Int?\n  createdAt        DateTime  @default(now())\n\n  @@index([branchId, createdAt])\n  @@index([patientName])\n}\n";

patchFile('src/app.ts', [
  { label: 'import', skipIf: "routes/rx", re: /^import \{ r as storeR \} from '\.\/routes\/store';.*$/m, add: "\nimport { r as rxR } from './routes/rx';", manual: "import { r as rxR } from './routes/rx';" },
  { label: 'mount', skipIf: 'rxR]', re: /\]\.forEach\(/, sub: ', rxR].forEach(', manual: 'add rxR to the array of routers in the api.use(...) line' },
]);
{
  const sp = path.join(ROOT, 'prisma/schema.prisma');
  if (fs.existsSync(sp)) {
    const cur = fs.readFileSync(sp, 'utf8');
    if (!cur.includes('model PrescriptionLog')) {
      const b = path.join(bak, 'prisma/schema.prisma');
      if (!fs.existsSync(b)) { fs.mkdirSync(path.dirname(b), { recursive: true }); fs.writeFileSync(b, cur); backedUp++; }
      fs.writeFileSync(sp, cur + (cur.endsWith('\n') ? '' : '\n') + MODELS);
      written++;
      console.log('Added PrescriptionLog model to prisma/schema.prisma');
    }
  }
}
console.log('\nNEXT STEP (database, one command): node scripts/neon-migrate.js "<connection string>" prescriptions');

console.log('Update complete: ' + written + ' files written/updated, ' + backedUp + ' old files backed up to ' + bak);
console.log('Done. Next: node scripts/neon-migrate.js "<connection string>" prescriptions');
