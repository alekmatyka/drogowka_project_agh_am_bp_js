package SimulationBackend;

import org.locationtech.jts.geom.Coordinate;

public class Vector2d {
    private double x;
    private double y;

    public Vector2d(double x, double y) {
        this.x = x;
        this.y = y;
    }

    public Vector2d(Coordinate coord) {
        this.x = coord.x;
        this.y = coord.y;
    }

    public static Vector2d fromPoints(Coordinate start, Coordinate end) {
        return new Vector2d(end.x - start.x, end.y - start.y);
    }

    // 3 Stare metody do ruchu po prostej narzie zostawiam
    public Vector2d normalize() {
        double length = Math.sqrt(x * x + y * y);
        if (length != 0) {
            return new Vector2d(x / length, y / length);
        }
        return new Vector2d(0, 0);
    }

    public Vector2d multiply(double scalar) {
        return new Vector2d(this.x * scalar, this.y * scalar);
    }

    public void add(Vector2d other) {
        this.x += other.x;
        this.y += other.y;
    }

    //Czy dojechał do węzła
    public double distance(Vector2d other) {
        return Math.sqrt(Math.pow(this.x - other.x, 2) + Math.pow(this.y - other.y, 2));
    }

    public double getX() {
        return x;
    }

    public double getY() {
        return y;
    }

    public void setX(double x) {
        this.x = x;
    }

    public void setY(double y) {
        this.y = y;
    }

    @Override
    public String toString() {
        return "Pos(" + x + ", " + y + ")";
    }

    public static double calculateCos(Vector2d v1, Vector2d v2) {
        double dotProduct = (v1.getX() * v2.getX()) + (v1.getY() * v2.getY());
        double mag1 = Math.sqrt(v1.getX() * v1.getX() + v1.getY() * v1.getY());
        double mag2 = Math.sqrt(v2.getX() * v2.getX() + v2.getY() * v2.getY());
        if (mag1 * mag2 == 0) return 1.0;
        return dotProduct / (mag1 * mag2);
    }

    public static double crossProduct(Vector2d v1, Vector2d v2){
        return v1.getX()*v2.getY() - v1.getY()*v2.getX();
    }
}
