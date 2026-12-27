// Un arranque normal no es una recuperación.
function serviceHealth(report, failure, recovery) {
    let interrupted = false;
    return {
        failed() {
            interrupted = true;
            report(failure);
        },
        ready() {
            if (!interrupted) return;
            interrupted = false;
            report(recovery);
        }
    };
}

module.exports = serviceHealth;
