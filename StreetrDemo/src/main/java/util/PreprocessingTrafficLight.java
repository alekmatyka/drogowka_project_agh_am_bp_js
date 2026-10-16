package util;

import org.locationtech.jts.geom.Coordinate;
import org.locationtech.jts.geom.Point;

import java.util.ArrayList;
import java.util.List;

public class PreprocessingTrafficLight {

    private Point loaction;

    private String id;

    private List<Coordinate> directions = new ArrayList<>();

    public PreprocessingTrafficLight(Point point, String id){
        this.loaction = point;
        this.id = id;
    }

    public void addDirection(Coordinate coordinate){
        if(!directions.contains(coordinate)){
            directions.add(coordinate);
        }
    }

    public Coordinate getCoordinate(){
        return this.loaction.getCoordinate();
    }

    public Point getLoaction() {
        return loaction;
    }

    public List<Coordinate> getDirections() {
        return directions;
    }

    public String getId() {
        return id;
    }

    @Override
    public String toString() {
        return "PreprocessingTrafficLight{" +
                "loaction=" + loaction.getCoordinate() +
                ", directions=" + directions +
                '}';
    }
}
